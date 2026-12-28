// Save the whole website on the device, so that it opens without internet.
// On localhost the newest files are wanted, so nothing is kept there.
export async function keepOffline() {
  if (!navigator.serviceWorker || location.hostname === "localhost") return false;
  try {
    await navigator.serviceWorker.register("sw.js");
    await navigator.serviceWorker.ready;
    return true;
  } catch { return false; } // the page still works, only not without internet next time
}
