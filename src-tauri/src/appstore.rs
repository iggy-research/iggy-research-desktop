//! Mac App Store: zakupy w aplikacji (StoreKit 2) i dostęp do katalogu notatek w App Sandbox.
//! Bez feature "appstore" (DMG, Windows, Linux) komendy odpowiadają, że App Store jest niedostępny.

#[cfg(all(feature = "appstore", target_os = "macos"))]
mod native {
    use std::ffi::{c_char, CStr, CString};

    extern "C" {
        fn iggy_free(p: *mut c_char);
        fn iggy_iap_listen();
        fn iggy_iap_products(ids_json: *const c_char) -> *mut c_char;
        fn iggy_iap_purchase(product_id: *const c_char, token: *const c_char) -> *mut c_char;
        fn iggy_iap_entitlements(sync: i32) -> *mut c_char;
        fn iggy_bookmark_create(path: *const c_char) -> *mut c_char;
        fn iggy_bookmark_resolve(b64: *const c_char) -> *mut c_char;
    }

    fn take(p: *mut c_char) -> String {
        let s = unsafe { CStr::from_ptr(p) }.to_string_lossy().into_owned();
        unsafe { iggy_free(p) };
        s
    }

    fn c(s: &str) -> Result<CString, String> {
        CString::new(s).map_err(|e| e.to_string())
    }

    pub fn listen() {
        unsafe { iggy_iap_listen() }
    }
    pub fn products(ids_json: &str) -> Result<String, String> {
        let ids = c(ids_json)?;
        Ok(take(unsafe { iggy_iap_products(ids.as_ptr()) }))
    }
    pub fn purchase(product_id: &str, token: &str) -> Result<String, String> {
        let (p, t) = (c(product_id)?, c(token)?);
        Ok(take(unsafe { iggy_iap_purchase(p.as_ptr(), t.as_ptr()) }))
    }
    pub fn entitlements(sync: bool) -> Result<String, String> {
        Ok(take(unsafe { iggy_iap_entitlements(sync as i32) }))
    }
    pub fn bookmark_create(path: &str) -> Result<String, String> {
        let p = c(path)?;
        Ok(take(unsafe { iggy_bookmark_create(p.as_ptr()) }))
    }
    pub fn bookmark_resolve(b64: &str) -> Result<String, String> {
        let b = c(b64)?;
        Ok(take(unsafe { iggy_bookmark_resolve(b.as_ptr()) }))
    }
}

#[cfg(all(feature = "appstore", target_os = "macos"))]
pub fn init() {
    native::listen();
}
#[cfg(not(all(feature = "appstore", target_os = "macos")))]
pub fn init() {}

/// Wywołanie natywne w wątku w tle (StoreKit czeka na odpowiedź App Store i okno zakupu).
#[allow(unused_variables)]
async fn run<F>(f: F) -> Result<String, String>
where
    F: FnOnce() -> Result<String, String> + Send + 'static,
{
    #[cfg(all(feature = "appstore", target_os = "macos"))]
    {
        return tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?;
    }
    #[allow(unreachable_code)]
    Err("App Store is not available in this build.".into())
}

/// true w buildzie Mac App Store.
#[tauri::command]
pub fn appstore_build() -> bool {
    cfg!(all(feature = "appstore", target_os = "macos"))
}

#[allow(unused_variables)]
#[tauri::command]
pub async fn iap_products(ids: Vec<String>) -> Result<String, String> {
    let ids = serde_json::to_string(&ids).map_err(|e| e.to_string())?;
    run(move || {
        #[cfg(all(feature = "appstore", target_os = "macos"))]
        return native::products(&ids);
        #[allow(unreachable_code)]
        Err(String::new())
    })
    .await
}

#[allow(unused_variables)]
#[tauri::command]
pub async fn iap_purchase(product_id: String, account_token: String) -> Result<String, String> {
    run(move || {
        #[cfg(all(feature = "appstore", target_os = "macos"))]
        return native::purchase(&product_id, &account_token);
        #[allow(unreachable_code)]
        Err(String::new())
    })
    .await
}

#[allow(unused_variables)]
#[tauri::command]
pub async fn iap_entitlements(sync: bool) -> Result<String, String> {
    run(move || {
        #[cfg(all(feature = "appstore", target_os = "macos"))]
        return native::entitlements(sync);
        #[allow(unreachable_code)]
        Err(String::new())
    })
    .await
}

/// Zakładka do katalogu (App Sandbox). Poza buildem App Store: pusty napis.
#[allow(unused_variables)]
#[tauri::command]
pub fn bookmark_create(path: String) -> Result<String, String> {
    #[cfg(all(feature = "appstore", target_os = "macos"))]
    return native::bookmark_create(&path);
    #[allow(unreachable_code)]
    Ok(String::new())
}

#[allow(unused_variables)]
#[tauri::command]
pub fn bookmark_resolve(bookmark: String) -> Result<String, String> {
    #[cfg(all(feature = "appstore", target_os = "macos"))]
    return native::bookmark_resolve(&bookmark);
    #[allow(unreachable_code)]
    Err("Bookmarks are only used in the App Store build.".into())
}
