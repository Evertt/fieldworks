//! The app's only way to the server (`src/mobile/transport.ts`): requests to the few paths the
//! bundled pages need, at the one origin the app was built for, with the session cookie kept here.
//! The page can't read that cookie, nor name another host, another path or an origin of its own.

use std::{
    collections::HashMap,
    io,
    sync::{Arc, LazyLock, Mutex},
    time::Duration,
};

use base64::{engine::general_purpose::STANDARD, Engine};
use cookie::{time::OffsetDateTime, Cookie};
use futures_util::StreamExt;
use reqwest::{
    header::{
        HeaderMap, HeaderName, HeaderValue, CONTENT_DISPOSITION, CONTENT_TYPE, COOKIE, ORIGIN,
        SET_COOKIE,
    },
    redirect::Policy,
    Client, Method, Response, Url,
};
use serde::{Deserialize, Serialize};
use tauri::{
    http,
    ipc::{Channel, InvokeResponseBody},
    Manager, State, UriSchemeContext, UriSchemeResponder, Wry,
};
use tokio::sync::oneshot;

use crate::vault::Vault;

/// The server's origin, without a slash at the end (`build.rs`).
const BACKEND: &str = env!("BACKEND");

/// The app's number, which the server may refuse as too old (`src/lib/mobile-app.ts`).
const APP_API: &str = env!("APP_API");

/// The request headers the page may set; the rest are made here.
const REQUEST_HEADERS: [&str; 5] = [
    "accept",
    "content-type",
    "x-sveltekit-pathname",
    "x-sveltekit-search",
    "x-sveltekit-remote",
];

/// The response headers the page gets. Not `set-cookie`, which is kept here, nor
/// `x-sveltekit-version`: a newer server would have SvelteKit reload the bundle again and again.
const RESPONSE_HEADERS: [&str; 4] = ["content-type", "location", "cache-control", "x-app-scope"];

/// The cookies the page's scripts may send along (`src/mobile/cookies.ts`).
const SCRIPT_COOKIES: [&str; 2] = ["PARAGLIDE_LOCALE", "TIME_ZONE"];

/// The page every plain form is sent to (signing out, switching organization, the demo's "View as"),
/// whichever it's on: `src/mobile/forms.ts` says why.
const FORM_PAGE: &str = "/login";

/// The routes of the server's files (`/photos/[id]`): the list `src/mobile/files.ts` goes by.
static FILE_ROUTES: LazyLock<Vec<String>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/mobile/files.json")).expect("a list of routes")
});

/// A cookie of the server's, with when it ends (seconds since 1970), if it said so.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
pub struct Kept {
    value: String,
    ends: Option<i64>,
}

pub type Cookies = HashMap<String, Kept>;

/// The cookies as they're written, with the server they're of: an app built for another starts signed
/// out, rather than sending it this one's session.
#[derive(Serialize, Deserialize)]
struct JarFile {
    backend: String,
    cookies: Cookies,
}

pub struct Backend {
    client: Client,
    /// None until it could be read from the vault, which a locked phone may refuse.
    jar: Mutex<Option<Cookies>>,
    vault: Vault,
    /// The cookies of the page's scripts, as its last request named them: a file is in the page's
    /// language and time zone too.
    scripts: Mutex<Vec<(String, String)>>,
    /// The requests under way, by the page's id: dropping one's sender stops it.
    running: Mutex<HashMap<u64, oneshot::Sender<()>>>,
}

#[derive(Deserialize)]
pub struct Request {
    id: u64,
    method: String,
    path: String,
    headers: Vec<(String, String)>,
    cookies: Vec<(String, String)>,
    /// Base64: Android's bridge carries text only.
    body: Option<String>,
}

#[derive(Serialize)]
pub struct Head {
    status: u16,
    headers: Vec<(String, String)>,
}

/// Whether `path` is a file of the server's: of one of `FILE_ROUTES`, with an id or a record's number
/// (`[number]`, which may have letters) for each of its parameters.
fn is_file(path: &str) -> bool {
    let is_value = |parameter: &str, given: &str| {
        !given.is_empty()
            && given.bytes().all(|byte| {
                byte.is_ascii_digit()
                    || parameter == "[number]"
                        && (byte.is_ascii_alphabetic() || b"-_".contains(&byte))
            })
    };
    FILE_ROUTES.iter().any(|route| {
        route.split('/').count() == path.split('/').count()
            && route.split('/').zip(path.split('/')).all(|(part, given)| {
                if part.starts_with('[') {
                    is_value(part, given)
                } else {
                    part == given
                }
            })
    })
}

/// Where the page's request goes, if it may send it: a remote function's, a plain form's, a QR
/// code's or a notification's. Judged by the URL as it's sent, and only if `path` was written that way: parsing drops
/// tabs and resolves `..`, in all their spellings.
fn target(method: &Method, path: &str) -> Option<Url> {
    let url = Url::parse(&format!("{BACKEND}{path}")).ok()?;
    let home = Url::parse(BACKEND).ok()?;
    let pathname = url.path();
    if url.origin() != home.origin()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || path.split('?').next() != Some(pathname)
    {
        return None;
    }
    let remote = pathname.starts_with("/_app/remote/");
    let form = || {
        pathname == FORM_PAGE
            && url
                .query()
                .is_some_and(|query| query.starts_with("/remote="))
    };
    let allowed = match *method {
        Method::GET => {
            remote || pathname.starts_with("/q/") || pathname.starts_with("/notifications/")
        }
        Method::POST => remote || form(),
        _ => false,
    };
    allowed.then_some(url)
}

/// Whether a script's cookie is one value: a `;` in it would add others, the session's too.
fn is_cookie_value(value: &str) -> bool {
    value
        .bytes()
        .all(|byte| byte.is_ascii_graphic() && !b"\";,\\".contains(&byte))
}

fn now() -> i64 {
    OffsetDateTime::now_utc().unix_timestamp()
}

impl Backend {
    pub fn new(vault: Vault) -> io::Result<Self> {
        let client = Client::builder()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(8))
            // Notices a connection that went away, which a live query would wait on for ever.
            .http2_keep_alive_interval(Duration::from_secs(10))
            .http2_keep_alive_timeout(Duration::from_secs(8))
            .http2_keep_alive_while_idle(true)
            .build()
            .map_err(io::Error::other)?;
        Ok(Self {
            client,
            jar: Mutex::default(),
            vault,
            scripts: Mutex::default(),
            running: Mutex::default(),
        })
    }

    /// Runs `change` on the cookies kept, and saves them if it changed any. While the vault can't be
    /// read it works on none, and saves nothing: that would overwrite the session in there.
    fn with_jar<T>(&self, change: impl FnOnce(&mut Cookies) -> T) -> T {
        let mut slot = self.jar.lock().unwrap();
        if slot.is_none() {
            match self.vault.load() {
                Ok(content) => {
                    *slot = Some(
                        content
                            .and_then(|json| serde_json::from_slice::<JarFile>(&json).ok())
                            .filter(|kept| kept.backend == BACKEND)
                            .map(|kept| kept.cookies)
                            .unwrap_or_default(),
                    );
                }
                Err(error) => {
                    eprintln!("The session couldn't be read: {error}");
                    return change(&mut Cookies::new());
                }
            }
        }
        let jar = slot.get_or_insert_default();
        let before = jar.clone();
        let result = change(jar);
        if *jar != before {
            if let Err(error) = self.save(jar) {
                eprintln!("The session couldn't be kept: {error}");
            }
        }
        result
    }

    /// The server's cookies that haven't ended.
    pub fn cookies(&self) -> Cookies {
        self.with_jar(|jar| {
            jar.retain(|_, cookie| cookie.ends.is_none_or(|ends| ends > now()));
            jar.clone()
        })
    }

    /// Keeps the cookies a response sets, and forgets those it ends. `sent` is what its request
    /// went with: when another request has signed in or out since, an answer that refreshes or ends
    /// that older session says nothing of the present one.
    fn keep_cookies(&self, headers: &HeaderMap, sent: &Cookies) {
        self.with_jar(|jar| {
            let before = jar.clone();
            for raw in headers
                .get_all(SET_COOKIE)
                .iter()
                .filter_map(|value| value.to_str().ok())
            {
                let Ok(cookie) = Cookie::parse(raw) else {
                    continue;
                };
                let ends = match cookie.max_age() {
                    Some(age) => Some(now().saturating_add(age.whole_seconds())),
                    None => cookie
                        .expires_datetime()
                        .map(OffsetDateTime::unix_timestamp),
                };
                let ended = ends.is_some_and(|ends| ends <= now());
                let value_in =
                    |cookies: &Cookies| cookies.get(cookie.name()).map(|kept| kept.value.clone());
                let sent = value_in(sent);
                if sent != value_in(&before) && (ended || sent.as_deref() == Some(cookie.value())) {
                    continue;
                }
                if ended {
                    jar.remove(cookie.name());
                } else {
                    let value = cookie.value().to_owned();
                    jar.insert(cookie.name().to_owned(), Kept { value, ends });
                }
            }
        });
    }

    fn save(&self, jar: &Cookies) -> io::Result<()> {
        let file = JarFile {
            backend: BACKEND.to_owned(),
            cookies: jar.clone(),
        };
        self.vault.save(&serde_json::to_vec(&file)?)
    }

    async fn send(
        &self,
        method: Method,
        url: Url,
        headers: HeaderMap,
        scripts: &[(String, String)],
        body: Vec<u8>,
    ) -> Result<Response, String> {
        let mut request = self
            .client
            .request(method, url)
            .headers(headers)
            // The pages are the server's own, bundled: SvelteKit takes remote calls from no other origin.
            .header(ORIGIN, BACKEND)
            .header("x-app-api", APP_API)
            .body(body);
        let own = self.cookies();
        let cookies = cookie_header(&own, scripts);
        if !cookies.is_empty() {
            request = request.header(COOKIE, cookies);
        }
        let response = request.send().await.map_err(|error| {
            // Only a failure to connect proves a write didn't reach the server. A timeout
            // after connecting may have lost the response to a committed change.
            if error.is_connect() {
                format!("unconnected: {error}")
            } else {
                format!("unreached: {error}")
            }
        })?;
        self.keep_cookies(response.headers(), &own);
        Ok(response)
    }

    /// Fetches the file at `path`, which must be one (`is_file()`).
    pub async fn download(&self, path: &str) -> Result<Download, String> {
        if !is_file(path) {
            return Err(format!("Not a file of the server's: {path}"));
        }
        let url = Url::parse(&format!("{BACKEND}{path}")).map_err(|error| error.to_string())?;
        let scripts = self.scripts.lock().unwrap().clone();
        let response = self
            .send(Method::GET, url, HeaderMap::new(), &scripts, Vec::new())
            .await?;
        let header = |name| {
            response
                .headers()
                .get(name)
                .and_then(|value| value.to_str().ok())
        };
        Ok(Download {
            status: response.status().as_u16(),
            kind: header(CONTENT_TYPE)
                .unwrap_or("application/octet-stream")
                .to_owned(),
            name: header(CONTENT_DISPOSITION).and_then(name_in),
            bytes: response
                .bytes()
                .await
                .map_err(|error| error.to_string())?
                .to_vec(),
        })
    }
}

/// A file of the server's.
pub struct Download {
    pub status: u16,
    pub kind: String,
    /// Its name, if the server gave one.
    pub name: Option<String>,
    pub bytes: Vec<u8>,
}

/// The name in a `content-disposition`: the server writes it in UTF-8 as `filename*`.
fn name_in(disposition: &str) -> Option<String> {
    let (_, encoded) = disposition.split_once("filename*=UTF-8''")?;
    let encoded = encoded.split(';').next()?.replace('+', "%2B");
    let url = Url::parse(&format!("name:?name={encoded}")).ok()?;
    let name = url.query_pairs().next()?.1.into_owned();
    Some(name)
}

/// The `cookie` header: the server's own, then the page's.
fn cookie_header(own: &Cookies, scripts: &[(String, String)]) -> String {
    let own = own
        .iter()
        .map(|(name, cookie)| format!("{name}={}", cookie.value));
    let page = scripts
        .iter()
        .filter(|(name, value)| SCRIPT_COOKIES.contains(&name.as_str()) && is_cookie_value(value))
        .map(|(name, value)| format!("{name}={value}"));
    own.chain(page).collect::<Vec<_>>().join("; ")
}

/// Sends the page's request and answers its status and headers; the body follows in parts over
/// `on_part`: bytes, then `null`, or `{ error }` if it breaks off.
#[tauri::command]
pub async fn backend_fetch(
    backend: State<'_, Arc<Backend>>,
    request: Request,
    on_part: Channel<InvokeResponseBody>,
) -> Result<Head, String> {
    let method =
        Method::from_bytes(request.method.as_bytes()).map_err(|error| error.to_string())?;
    let Some(url) = target(&method, &request.path) else {
        return Err(format!(
            "Not a request the app makes: {method} {}",
            request.path
        ));
    };
    let mut headers = HeaderMap::new();
    for (name, value) in &request.headers {
        if REQUEST_HEADERS.contains(&name.to_ascii_lowercase().as_str()) {
            headers.insert(
                HeaderName::from_bytes(name.as_bytes()).map_err(|error| error.to_string())?,
                HeaderValue::from_str(value).map_err(|error| error.to_string())?,
            );
        }
    }
    let body = match &request.body {
        Some(text) => STANDARD.decode(text).map_err(|error| error.to_string())?,
        None => Vec::new(),
    };

    backend.scripts.lock().unwrap().clone_from(&request.cookies);
    let (stop, mut stopped) = oneshot::channel::<()>();
    backend.running.lock().unwrap().insert(request.id, stop);
    let sent = tokio::select! {
        sent = backend.send(method, url, headers, &request.cookies, body) => sent,
        _ = &mut stopped => Err("Cancelled".into()),
    };
    let response = match sent {
        Ok(response) => response,
        Err(error) => {
            backend.running.lock().unwrap().remove(&request.id);
            return Err(error);
        }
    };

    let head = Head {
        status: response.status().as_u16(),
        headers: RESPONSE_HEADERS
            .iter()
            .filter_map(|name| {
                let value = response.headers().get(*name)?.to_str().ok()?;
                Some(((*name).to_owned(), value.to_owned()))
            })
            .collect(),
    };

    let backend = Arc::clone(&backend);
    tauri::async_runtime::spawn(async move {
        let mut body = response.bytes_stream();
        let end = loop {
            tokio::select! {
                part = body.next() => match part {
                    Some(Ok(bytes)) => {
                        if on_part.send(InvokeResponseBody::Raw(bytes.to_vec())).is_err() {
                            break None;
                        }
                    }
                    Some(Err(error)) => {
                        break Some(serde_json::json!({ "error": error.to_string() }).to_string());
                    }
                    None => break Some("null".to_owned()),
                },
                _ = &mut stopped => break None,
            }
        };
        backend.running.lock().unwrap().remove(&request.id);
        if let Some(end) = end {
            let _ = on_part.send(InvokeResponseBody::Json(end));
        }
    });
    Ok(head)
}

/// Stops a request the page no longer waits for (a live query it left).
#[tauri::command]
pub fn backend_cancel(backend: State<'_, Arc<Backend>>, id: u64) {
    backend.running.lock().unwrap().remove(&id);
}

/// Stops every request of the page before this one: its live queries would run on, unheard.
#[tauri::command]
pub fn backend_cancel_all(backend: State<'_, Arc<Backend>>) {
    backend.running.lock().unwrap().clear();
}

/// Answers `backend://localhost/<path>` with the server's file at that path (`src/mobile/files.ts`).
pub fn serve_file(
    context: UriSchemeContext<'_, Wry>,
    request: http::Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let backend = Arc::clone(&context.app_handle().state::<Arc<Backend>>());
    let path = request.uri().path().replacen("%2F", "/", 8);
    // `convertFileSrc()` puts a slash before the encoded path, which has its own.
    let path = path
        .strip_prefix('/')
        .filter(|rest| rest.starts_with('/'))
        .unwrap_or(&path)
        .to_owned();
    tauri::async_runtime::spawn(async move {
        let answer = |status: u16, kind: &str, body: Vec<u8>| {
            http::Response::builder()
                .status(status)
                .header(http::header::CONTENT_TYPE, kind)
                .header(http::header::X_CONTENT_TYPE_OPTIONS, "nosniff")
                // Not to be seen by who signs in next.
                .header(http::header::CACHE_CONTROL, "no-store")
                .body(body)
                .expect("a valid response")
        };
        if request.method() != http::Method::GET {
            return responder.respond(answer(404, "text/plain", Vec::new()));
        }
        match backend.download(&path).await {
            Ok(file) => responder.respond(answer(file.status, &file.kind, file.bytes)),
            Err(_) => responder.respond(answer(502, "text/plain", Vec::new())),
        }
    });
}

#[cfg(test)]
mod tests {
    use std::{
        fs,
        path::{Path, PathBuf},
    };

    use super::*;

    #[test]
    fn sends_only_what_the_pages_need() {
        for path in [
            "/_app/remote/abc/getMyOrder?payload=x",
            "/q/token",
            "/notifications/7",
        ] {
            assert!(target(&Method::GET, path).is_some(), "{path}");
        }
        for path in ["/_app/remote/abc/login", "/login?/remote=abc%2FsignOut"] {
            assert!(target(&Method::POST, path).is_some(), "{path}");
        }
        for path in [
            "/api/auth/get-session",
            "/api/auth/sign-out?/remote=a",
            "/_app/remote/../../api/auth/sign-out",
            "/_app/remote/%2e%2e/api",
            "/_app/remote/.\t./.\n./api/auth/sign-out",
            "/_app/remote\\..\\..\\api",
            "/my/../api/auth/sign-out?/remote=a",
            "/_app/remote/abc#part",
            "//evil.example/_app/remote/",
            "@evil.example/_app/remote/",
            ".evil.example/_app/remote/",
            "/my",
            "/",
            "/orders?/remote=a",
            "/my?/remote=a",
            "/login",
        ] {
            assert!(target(&Method::GET, path).is_none(), "{path}");
            assert!(target(&Method::POST, path).is_none(), "{path}");
        }
        assert!(target(&Method::DELETE, "/_app/remote/abc").is_none());
    }

    #[test]
    fn reads_a_files_name() {
        let header = "inline; filename=\"Kop_.pdf\"; filename*=UTF-8''Kopie%20caf%C3%A9+1.pdf";
        assert_eq!(name_in(header).as_deref(), Some("Kopie café+1.pdf"));
        assert_eq!(name_in("inline"), None);
    }

    #[test]
    fn serves_only_files() {
        assert!(is_file("/documents/order/12") && is_file("/documents/location/12"));
        assert!(is_file("/work-orders/12"));
        assert!(is_file("/photos/12") && is_file("/documents/3") && is_file("/condition/photos/4"));
        assert!(!is_file("/photos/") && !is_file("/photos/12/../..") && !is_file("/my"));
        assert!(!is_file("/documents/order/") && !is_file("/documents/other/12"));
        assert!(is_file("/invoices/2026-0012/pdf") && is_file("/partners/photos/3/4"));
        assert!(!is_file("/invoices/2026-0012") && !is_file("/invoices/../pdf"));
        assert!(!is_file("/photos/abc") && !is_file("/documents/location"));
        assert!(!is_file("/partners/photos/a/4"));
        assert!(!is_file("/invoices/a%2Fb/pdf") && !is_file("/invoices//pdf"));
    }

    fn open(folder: &Path) -> Backend {
        Backend::new(Vault::new(folder.to_owned(), "com.example.app").unwrap()).unwrap()
    }

    fn jar(name: &str) -> (PathBuf, Backend) {
        let folder = std::env::temp_dir().join(format!("fieldworks-{name}-{}", std::process::id()));
        let backend = open(&folder);
        (folder, backend)
    }

    fn setting(cookie: &'static str) -> HeaderMap {
        HeaderMap::from_iter([(SET_COOKIE, HeaderValue::from_static(cookie))])
    }

    #[test]
    fn keeps_and_ends_the_session() {
        let (folder, backend) = jar("keeps");
        backend.keep_cookies(
            &setting("session=a%3Db; Max-Age=60; HttpOnly"),
            &Cookies::new(),
        );

        let restarted = open(&folder);
        let page = [
            ("TIME_ZONE", "Europe%2FAmsterdam"),
            ("PARAGLIDE_LOCALE", "nl; session=forged"),
            ("session", "forged"),
        ]
        .map(|(name, value)| (name.to_owned(), value.to_owned()));
        let own = restarted.cookies();
        assert_eq!(
            cookie_header(&own, &page),
            "session=a%3Db; TIME_ZONE=Europe%2FAmsterdam"
        );

        restarted.keep_cookies(&setting("session=; Max-Age=0"), &own);
        assert!(restarted.cookies().is_empty());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn keeps_no_session_of_another_server_nor_one_that_ended() {
        let (folder, backend) = jar("scoped");
        backend.keep_cookies(&setting("session=a; Max-Age=60"), &Cookies::new());
        backend.with_jar(|jar| jar.get_mut("session").unwrap().ends = Some(now() - 1));
        assert!(backend.cookies().is_empty());

        let file = folder.join("cookies.json");
        let written = fs::read_to_string(&file).unwrap();
        fs::write(&file, written.replace(BACKEND, "https://other.example")).unwrap();
        assert!(open(&folder).cookies().is_empty());
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn leaves_a_session_it_cannot_read_alone() {
        let (folder, backend) = jar("unread");
        backend.keep_cookies(&setting("session=a; Max-Age=60"), &Cookies::new());
        let (file, aside) = (folder.join("cookies.json"), folder.join("aside"));
        fs::rename(&file, &aside).unwrap();
        // A folder in its place: there, but not to be read.
        fs::create_dir(&file).unwrap();
        let locked = open(&folder);
        locked.keep_cookies(&setting("other=b; Max-Age=60"), &Cookies::new());
        assert!(locked.cookies().is_empty());

        fs::remove_dir(&file).unwrap();
        fs::rename(&aside, &file).unwrap();
        assert_eq!(cookie_header(&locked.cookies(), &[]), "session=a");
        fs::remove_dir_all(folder).unwrap();
    }

    #[test]
    fn a_late_answer_leaves_the_new_session() {
        let (folder, backend) = jar("late");
        backend.keep_cookies(&setting("session=old; Max-Age=60"), &Cookies::new());
        let sent = backend.cookies();
        backend.keep_cookies(&setting("session=new; Max-Age=60"), &sent);

        backend.keep_cookies(&setting("session=old; Max-Age=60"), &sent);
        backend.keep_cookies(&setting("session=; Max-Age=0"), &sent);
        assert_eq!(cookie_header(&backend.cookies(), &[]), "session=new");
        fs::remove_dir_all(folder).unwrap();
    }
}
