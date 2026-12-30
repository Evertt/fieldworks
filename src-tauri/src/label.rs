//! An iOS-only local lookup. Never give the image a file name or send it to the backend.
#[tauri::command]
pub async fn read_label(request: tauri::ipc::Request<'_>) -> Result<Vec<String>, ()> {
    #[cfg(target_os = "ios")]
    {
        let tauri::ipc::InvokeBody::Raw(data) = request.body() else {
            return Err(());
        };
        if data.len() > 5 * 1024 * 1024 || !data.starts_with(&[0xff, 0xd8, 0xff]) {
            return Err(());
        }
        let bytes = data.clone();
        tauri::async_runtime::spawn_blocking(move || recognize(&bytes))
            .await
            .map_err(|_| ())?
    }
    #[cfg(not(target_os = "ios"))]
    {
        let _ = request;
        Err(())
    }
}

#[cfg(target_os = "ios")]
fn recognize(bytes: &[u8]) -> Result<Vec<String>, ()> {
    extern "C" {
        fn fieldworks_read_label(
            bytes: *const u8,
            length: usize,
            output: *mut u8,
            capacity: usize,
        ) -> usize;
    }
    let mut output = vec![0; 32 * 1024];
    // SAFETY: the Objective-C function uses both slices synchronously and never
    // writes more than capacity. It returns 0 if the result doesn't fit.
    let length = unsafe {
        fieldworks_read_label(
            bytes.as_ptr(),
            bytes.len(),
            output.as_mut_ptr(),
            output.len(),
        )
    };
    serde_json::from_slice(output.get(..length).ok_or(())?).map_err(|_| ())
}
