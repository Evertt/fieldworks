//! The app's only way to the server (`src/mobile/transport.ts`): requests to the few paths the
//! bundled pages need, at the one origin the app was built for, with the session cookie kept here.
//! The page can't read that cookie, nor name another host, another path or an origin of its own.

use std::{
    collections::HashMap,
    fs, io,
    path::PathBuf,
    sync::{Arc, Mutex},
    time::Duration,
};

use base64::{engine::general_purpose::STANDARD, Engine};
use cookie::{time::OffsetDateTime, Cookie};
use futures_util::StreamExt;
use reqwest::{
    header::{HeaderMap, HeaderName, HeaderValue, CONTENT_TYPE, COOKIE, ORIGIN, SET_COOKIE},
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

/// The server's origin, without a slash at the end (`build.rs`).
const BACKEND: &str = env!("BACKEND");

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
const RESPONSE_HEADERS: [&str; 3] = ["content-type", "location", "cache-control"];

/// The cookies the page's scripts may send along (`src/mobile/cookies.ts`).
const SCRIPT_COOKIES: [&str; 2] = ["PARAGLIDE_LOCALE", "TIME_ZONE"];

/// The bundled pages a plain form is sent from, and all below `/my`.
const FORM_PAGES: [&str; 3] = ["/login", "/my", "/transport/driver"];

/// A cookie of the server's, with when it ends (seconds since 1970), if it said so.
#[derive(Clone, PartialEq, Serialize, Deserialize)]
struct Kept {
    value: String,
    ends: Option<i64>,
}

type Cookies = HashMap<String, Kept>;

/// The cookies as they're written, with the server they're of: an app built for another starts signed
/// out, rather than sending it this one's session.
#[derive(Serialize, Deserialize)]
struct JarFile {
    backend: String,
    cookies: Cookies,
}

pub struct Backend {
    client: Client,
    jar: Mutex<Cookies>,
    jar_file: PathBuf,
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

/// Whether `path` is a file of the server's: `/photos/<id>`, `/documents/<id>`, `/condition/photos/<id>`.
fn is_file(path: &str) -> bool {
    ["/photos/", "/documents/", "/condition/photos/"]
        .iter()
        .filter_map(|folder| path.strip_prefix(folder))
        .any(|id| !id.is_empty() && id.bytes().all(|byte| byte.is_ascii_digit()))
}

/// Where the page's request goes, if it may send it: a remote function's, a plain form's or a QR
/// code's. Judged by the URL as it's sent, and only if `path` was written that way: parsing drops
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
        url.query().is_some_and(|query| query.starts_with("/remote="))
            && (FORM_PAGES.contains(&pathname) || pathname.starts_with("/my/"))
    };
    let allowed = match *method {
        Method::GET => remote || pathname.starts_with("/q/"),
        Method::POST => remote || form(),
        _ => false,
    };
    allowed.then_some(url)
}

/// Whether a script's cookie is one value: a `;` in it would add others, the session's too.
fn is_cookie_value(value: &str) -> bool {
    value.bytes().all(|byte| byte.is_ascii_graphic() && !b"\";,\\".contains(&byte))
}

fn now() -> i64 {
    OffsetDateTime::now_utc().unix_timestamp()
}

impl Backend {
    pub fn new(jar_file: PathBuf) -> io::Result<Self> {
        if let Some(folder) = jar_file.parent() {
            fs::create_dir_all(folder)?;
        }
        let jar = fs::read(&jar_file)
            .ok()
            .and_then(|json| serde_json::from_slice::<JarFile>(&json).ok())
            .filter(|kept| kept.backend == BACKEND)
            .map(|kept| kept.cookies)
            .unwrap_or_default();
        let client = Client::builder()
            .redirect(Policy::none())
            .connect_timeout(Duration::from_secs(15))
            .build()
            .map_err(io::Error::other)?;
        Ok(Self {
            client,
            jar: Mutex::new(jar),
            jar_file,
            running: Mutex::default(),
        })
    }

    /// The server's cookies that haven't ended.
    fn cookies(&self) -> Cookies {
        let mut jar = self.jar.lock().unwrap();
        jar.retain(|_, cookie| cookie.ends.is_none_or(|ends| ends > now()));
        jar.clone()
    }

    /// Keeps the cookies a response sets, and forgets those it ends. `sent` is what its request
    /// went with: when another request has signed in or out since, an answer that refreshes or ends
    /// that older session says nothing of the present one.
    fn keep_cookies(&self, headers: &HeaderMap, sent: &Cookies) {
        let mut jar = self.jar.lock().unwrap();
        let before = jar.clone();
        for raw in headers.get_all(SET_COOKIE).iter().filter_map(|value| value.to_str().ok()) {
            let Ok(cookie) = Cookie::parse(raw) else { continue };
            let ends = match cookie.max_age() {
                Some(age) => Some(now().saturating_add(age.whole_seconds())),
                None => cookie.expires_datetime().map(OffsetDateTime::unix_timestamp),
            };
            let ended = ends.is_some_and(|ends| ends <= now());
            let value_in = |cookies: &Cookies| cookies.get(cookie.name()).map(|kept| kept.value.clone());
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
        if *jar != before {
            if let Err(error) = self.save(&jar) {
                eprintln!("The session couldn't be kept: {error}");
            }
        }
    }

    /// Written beside the file, then put in its place, so a crash never leaves half a jar.
    fn save(&self, jar: &Cookies) -> io::Result<()> {
        let file = JarFile { backend: BACKEND.to_owned(), cookies: jar.clone() };
        let draft = self.jar_file.with_extension("tmp");
        fs::write(&draft, serde_json::to_vec(&file)?)?;
        fs::rename(draft, &self.jar_file)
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
            .body(body);
        let own = self.cookies();
        let cookies = cookie_header(&own, scripts);
        if !cookies.is_empty() {
            request = request.header(COOKIE, cookies);
        }
        let response = request.send().await.map_err(|error| error.to_string())?;
        self.keep_cookies(response.headers(), &own);
        Ok(response)
    }
}

/// The `cookie` header: the server's own, then the page's.
fn cookie_header(own: &Cookies, scripts: &[(String, String)]) -> String {
    let own = own.iter().map(|(name, cookie)| format!("{name}={}", cookie.value));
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
    let method = Method::from_bytes(request.method.as_bytes()).map_err(|error| error.to_string())?;
    let Some(url) = target(&method, &request.path) else {
        return Err(format!("Not a request the app makes: {method} {}", request.path));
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
    let path = path.strip_prefix('/').filter(|rest| rest.starts_with('/')).unwrap_or(&path).to_owned();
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
        if request.method() != http::Method::GET || !is_file(&path) {
            return responder.respond(answer(404, "text/plain", Vec::new()));
        }
        let url = Url::parse(&format!("{BACKEND}{path}")).expect("a path of digits");
        let response = match backend.send(Method::GET, url, HeaderMap::new(), &[], Vec::new()).await {
            Ok(response) => response,
            Err(_) => return responder.respond(answer(502, "text/plain", Vec::new())),
        };
        let status = response.status().as_u16();
        let kind = response
            .headers()
            .get(CONTENT_TYPE)
            .and_then(|value| value.to_str().ok())
            .unwrap_or("application/octet-stream")
            .to_owned();
        match response.bytes().await {
            Ok(bytes) => responder.respond(answer(status, &kind, bytes.to_vec())),
            Err(_) => responder.respond(answer(502, "text/plain", Vec::new())),
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sends_only_what_the_pages_need() {
        for path in ["/_app/remote/abc/getMyOrder?payload=x", "/q/token"] {
            assert!(target(&Method::GET, path).is_some(), "{path}");
        }
        for path in ["/_app/remote/abc/login", "/my?/remote=abc%2FsignOut", "/my/ORD-1?/remote=a"] {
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
        ] {
            assert!(target(&Method::GET, path).is_none(), "{path}");
            assert!(target(&Method::POST, path).is_none(), "{path}");
        }
        assert!(target(&Method::DELETE, "/_app/remote/abc").is_none());
    }

    #[test]
    fn serves_only_files() {
        assert!(is_file("/photos/12") && is_file("/documents/3") && is_file("/condition/photos/4"));
        assert!(!is_file("/photos/") && !is_file("/photos/12/../..") && !is_file("/my"));
    }

    fn jar(name: &str) -> (PathBuf, Backend) {
        let file = std::env::temp_dir().join(format!("fieldworks-{name}-{}.json", std::process::id()));
        let backend = Backend::new(file.clone()).unwrap();
        (file, backend)
    }

    fn setting(cookie: &'static str) -> HeaderMap {
        HeaderMap::from_iter([(SET_COOKIE, HeaderValue::from_static(cookie))])
    }

    #[test]
    fn keeps_and_ends_the_session() {
        let (file, backend) = jar("keeps");
        backend.keep_cookies(&setting("session=a%3Db; Max-Age=60; HttpOnly"), &Cookies::new());

        let restarted = Backend::new(file.clone()).unwrap();
        let page = [
            ("TIME_ZONE", "Europe%2FAmsterdam"),
            ("PARAGLIDE_LOCALE", "nl; session=forged"),
            ("session", "forged"),
        ]
        .map(|(name, value)| (name.to_owned(), value.to_owned()));
        let own = restarted.cookies();
        assert_eq!(cookie_header(&own, &page), "session=a%3Db; TIME_ZONE=Europe%2FAmsterdam");

        restarted.keep_cookies(&setting("session=; Max-Age=0"), &own);
        assert!(restarted.cookies().is_empty());
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn keeps_no_session_of_another_server_nor_one_that_ended() {
        let (file, backend) = jar("scoped");
        backend.keep_cookies(&setting("session=a; Max-Age=60"), &Cookies::new());
        backend.jar.lock().unwrap().get_mut("session").unwrap().ends = Some(now() - 1);
        assert!(backend.cookies().is_empty());

        let written = fs::read_to_string(&file).unwrap();
        fs::write(&file, written.replace(BACKEND, "https://other.example")).unwrap();
        assert!(Backend::new(file.clone()).unwrap().cookies().is_empty());
        fs::remove_file(file).unwrap();
    }

    #[test]
    fn a_late_answer_leaves_the_new_session() {
        let (file, backend) = jar("late");
        backend.keep_cookies(&setting("session=old; Max-Age=60"), &Cookies::new());
        let sent = backend.cookies();
        backend.keep_cookies(&setting("session=new; Max-Age=60"), &sent);

        backend.keep_cookies(&setting("session=old; Max-Age=60"), &sent);
        backend.keep_cookies(&setting("session=; Max-Age=0"), &sent);
        assert_eq!(cookie_header(&backend.cookies(), &[]), "session=new");
        fs::remove_file(file).unwrap();
    }
}
