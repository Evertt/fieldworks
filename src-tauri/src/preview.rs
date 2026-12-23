//! Shows a document of the server's in the system's own viewer (all its pages, zooming, sharing).
//! iOS only: elsewhere `src/mobile/files.ts` shows it in the page.

use std::{fs, io, path::PathBuf, sync::Arc};

use tauri::{AppHandle, Manager, State, WebviewWindow};

use crate::backend::{Backend, Download};

/// Where the documents shown are written, for the viewer to read: emptied at the start and before
/// each, so at most the last one is there, also after a crash.
fn folder(app: &AppHandle) -> io::Result<PathBuf> {
    let folder = app
        .path()
        .app_cache_dir()
        .map_err(io::Error::other)?
        .join("preview");
    match fs::remove_dir_all(&folder) {
        Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
        _ => {}
    }
    Ok(folder)
}

pub fn clear(app: &AppHandle) {
    if let Err(error) = folder(app) {
        eprintln!("The last document shown couldn't be removed: {error}");
    }
}

/// `name` as a file's: the viewer's title, and what sharing calls it.
fn file_name(name: &str) -> String {
    let name: String = name
        .chars()
        .map(|char| {
            if char.is_alphanumeric() || " .-_()".contains(char) {
                char
            } else {
                '-'
            }
        })
        .take(120)
        .collect();
    let name = name.trim_matches([' ', '.']);
    if name.is_empty() {
        "document.pdf".into()
    } else {
        name.into()
    }
}

/// One at a time: a second would take the first one's file from under it.
static BUSY: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

/// Shows the file at `path`, and answers whether this device's viewer could.
#[tauri::command]
pub async fn preview_file(
    window: WebviewWindow,
    backend: State<'_, Arc<Backend>>,
    path: String,
) -> Result<bool, String> {
    if !cfg!(target_os = "ios") {
        return Ok(false);
    }
    // Tapped twice.
    let Ok(_busy) = BUSY.try_lock() else {
        return Ok(true);
    };
    let session = backend.cookies();
    let Download {
        status,
        name,
        bytes,
        ..
    } = backend.download(&path).await?;
    if status != 200 {
        return Err(format!("The server answered {status}"));
    }
    // It took a while, and who asked for it may have signed out: it's not for who is there now.
    if backend.cookies() != session {
        return Ok(true);
    }
    let write = || {
        let folder = folder(window.app_handle())?;
        fs::create_dir_all(&folder)?;
        let file = folder.join(file_name(&name.unwrap_or_default()));
        fs::write(&file, &bytes)?;
        io::Result::Ok(file)
    };
    let file = write().map_err(|error| error.to_string())?;
    show(&window, file).await
}

#[cfg(not(target_os = "ios"))]
async fn show(_window: &WebviewWindow, _file: PathBuf) -> Result<bool, String> {
    Ok(false)
}

#[cfg(target_os = "ios")]
async fn show(window: &WebviewWindow, file: PathBuf) -> Result<bool, String> {
    let (answer, shown) = tokio::sync::oneshot::channel();
    window
        .with_webview(move |webview| {
            let _ = answer.send(viewer::show(webview.view_controller(), file));
        })
        .map_err(|error| error.to_string())?;
    shown.await.map_err(|error| error.to_string())
}

#[cfg(target_os = "ios")]
mod viewer {
    use std::{cell::RefCell, ffi::c_void, fs, path::PathBuf};

    use objc2::{
        define_class, msg_send, rc::Retained, runtime::ProtocolObject, DefinedClass,
        MainThreadMarker, MainThreadOnly,
    };
    use objc2_foundation::{NSObject, NSObjectProtocol, NSString, NSURL};
    use objc2_ui_kit::{
        UIDocumentInteractionController, UIDocumentInteractionControllerDelegate, UIViewController,
    };

    struct Shown {
        over: Retained<UIViewController>,
        file: PathBuf,
    }

    define_class!(
        // SAFETY: NSObject asks nothing of its subclasses, and this one has no `Drop`.
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[ivars = Shown]
        struct Delegate;

        unsafe impl NSObjectProtocol for Delegate {}

        unsafe impl UIDocumentInteractionControllerDelegate for Delegate {
            #[unsafe(method_id(documentInteractionControllerViewControllerForPreview:))]
            fn over(
                &self,
                _viewer: &UIDocumentInteractionController,
            ) -> Retained<UIViewController> {
                self.ivars().over.clone()
            }

            #[unsafe(method(documentInteractionControllerDidEndPreview:))]
            fn ended(&self, _viewer: &UIDocumentInteractionController) {
                let _ = fs::remove_file(&self.ivars().file);
            }
        }
    );

    thread_local! {
        /// The viewer keeps neither itself nor its delegate alive.
        static LAST: RefCell<Option<(Retained<UIDocumentInteractionController>, Retained<Delegate>)>> =
            const { RefCell::new(None) };
    }

    /// Shows `file` over the webview's controller. Call it on the main thread, as `with_webview()` does.
    pub fn show(over: *mut c_void, file: PathBuf) -> bool {
        let Some(main) = MainThreadMarker::new() else {
            return false;
        };
        // SAFETY: Tauri answers the webview's view controller, alive while its closure runs.
        let Some(over) = (unsafe { Retained::retain(over.cast::<UIViewController>()) }) else {
            return false;
        };
        let url = NSURL::fileURLWithPath(&NSString::from_str(&file.to_string_lossy()));
        let viewer = UIDocumentInteractionController::interactionControllerWithURL(&url, main);
        let delegate = Delegate::alloc(main).set_ivars(Shown { over, file });
        // SAFETY: NSObject's `init`, once the ivars are set.
        let delegate: Retained<Delegate> = unsafe { msg_send![super(delegate), init] };
        viewer.setDelegate(Some(ProtocolObject::from_ref(&*delegate)));
        let shown = viewer.presentPreviewAnimated(true);
        LAST.set(Some((viewer, delegate)));
        shown
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_a_file_in_its_own_folder() {
        assert_eq!(
            file_name("Handleiding (dock 03).pdf"),
            "Handleiding (dock 03).pdf"
        );
        assert_eq!(file_name("../../Library/x.pdf"), "-..-Library-x.pdf");
        assert_eq!(file_name(".."), "document.pdf");
    }
}
