import Foundation
import StoreKit

// Funkcje C wywoływane z Rusta (src-tauri/src/appstore.rs). Zwracają JSON jako napis C, zwalniany przez iggy_free.
// Wywołania są blokujące: Rust woła je z wątku w tle (spawn_blocking), a nie z wątku głównego.

private func cString(_ s: String) -> UnsafeMutablePointer<CChar> { strdup(s)! }

private func json(_ obj: Any) -> UnsafeMutablePointer<CChar> {
    let data = (try? JSONSerialization.data(withJSONObject: obj)) ?? Data("{}".utf8)
    return cString(String(decoding: data, as: UTF8.self))
}

/// Uruchamia kod async i czeka na wynik (z wątku w tle).
private func blocking<T>(_ body: @escaping () async -> T) -> T {
    let sem = DispatchSemaphore(value: 0)
    var result: T?
    Task.detached {
        result = await body()
        sem.signal()
    }
    sem.wait()
    return result!
}

private var updatesTask: Task<Void, Never>?

@_cdecl("iggy_free")
public func iggyFree(_ ptr: UnsafeMutablePointer<CChar>?) { free(ptr) }

/// Nasłuch transakcji spoza przycisku zakupu (Ask to Buy, odnowienia, zakup na innym urządzeniu): kończy je.
/// Serwer dowiaduje się o nich z App Store Server Notifications (appAccountToken wiąże je z kontem).
@_cdecl("iggy_iap_listen")
public func iggyIapListen() {
    guard updatesTask == nil else { return }
    updatesTask = Task.detached {
        for await update in Transaction.updates {
            if case .verified(let tx) = update { await tx.finish() }
        }
    }
}

/// Produkty: wejście — tablica JSON identyfikatorów; wynik — [{id, name, price}].
@_cdecl("iggy_iap_products")
public func iggyIapProducts(_ idsJson: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar> {
    let ids = (try? JSONSerialization.jsonObject(with: Data(String(cString: idsJson).utf8))) as? [String] ?? []
    return blocking {
        do {
            let products = try await Product.products(for: ids)
            return json(products.map { ["id": $0.id, "name": $0.displayName, "price": $0.displayPrice] })
        } catch {
            return json(["error": error.localizedDescription])
        }
    }
}

/// Zakup. Wynik: {status: success|pending|cancelled, jws?} albo {error}.
@_cdecl("iggy_iap_purchase")
public func iggyIapPurchase(_ productId: UnsafePointer<CChar>, _ accountToken: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar> {
    let id = String(cString: productId)
    let token = UUID(uuidString: String(cString: accountToken))
    return blocking {
        do {
            guard let product = try await Product.products(for: [id]).first else {
                return json(["error": "Product not found: \(id)"])
            }
            var options: Set<Product.PurchaseOption> = []
            if let token { options.insert(.appAccountToken(token)) }
            switch try await product.purchase(options: options) {
            case .success(let verification):
                switch verification {
                case .verified(let tx):
                    await tx.finish()
                    return json(["status": "success", "jws": verification.jwsRepresentation])
                case .unverified(_, let err):
                    return json(["error": "Unverified transaction: \(err.localizedDescription)"])
                }
            case .pending:
                return json(["status": "pending"])
            case .userCancelled:
                return json(["status": "cancelled"])
            @unknown default:
                return json(["status": "cancelled"])
            }
        } catch {
            return json(["error": error.localizedDescription])
        }
    }
}

/// Aktywne subskrypcje (podpisane transakcje). sync=1 najpierw synchronizuje z App Store („Przywróć zakupy”).
@_cdecl("iggy_iap_entitlements")
public func iggyIapEntitlements(_ sync: Int32) -> UnsafeMutablePointer<CChar> {
    blocking {
        do {
            if sync != 0 { try await AppStore.sync() }
            var out: [String] = []
            for await result in Transaction.currentEntitlements {
                if case .verified(let tx) = result, tx.productType == .autoRenewable {
                    out.append(result.jwsRepresentation)
                }
            }
            return json(["transactions": out])
        } catch {
            return json(["error": error.localizedDescription])
        }
    }
}

/// Zakładka z zakresem bezpieczeństwa dla katalogu wybranego w oknie wyboru (App Sandbox): base64 albo "".
@_cdecl("iggy_bookmark_create")
public func iggyBookmarkCreate(_ path: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar> {
    let url = URL(fileURLWithPath: String(cString: path))
    let data = try? url.bookmarkData(options: [.withSecurityScope], includingResourceValuesForKeys: nil, relativeTo: nil)
    return cString(data?.base64EncodedString() ?? "")
}

/// Otwiera dostęp do katalogu z zakładki. Wynik: {path, stale} albo {error}.
@_cdecl("iggy_bookmark_resolve")
public func iggyBookmarkResolve(_ b64: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar> {
    guard let data = Data(base64Encoded: String(cString: b64)) else { return json(["error": "Invalid bookmark"]) }
    var stale = false
    do {
        let url = try URL(resolvingBookmarkData: data, options: [.withSecurityScope], relativeTo: nil,
                          bookmarkDataIsStale: &stale)
        guard url.startAccessingSecurityScopedResource() else { return json(["error": "Access denied"]) }
        return json(["path": url.path, "stale": stale])
    } catch {
        return json(["error": error.localizedDescription])
    }
}
