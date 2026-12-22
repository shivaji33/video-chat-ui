// Screen calls are one-way and independent of the camera call.
export function createScreens(peer, name, update, notify) {
  const outgoing = new Map(),
    incoming = new Map(),
    viewers = new Set();
  let display,
    disposed = false,
    picking = false;
  function send(id) {
    viewers.add(id);
    if (!display || outgoing.has(id)) return;
    try {
      const call = peer.call(id, display, {
        metadata: { kind: "screen", name },
      });
      outgoing.set(id, call);
      const clear = () => {
        if (outgoing.get(id) === call) outgoing.delete(id);
      };
      call.on("close", clear);
      call.on("error", () => {
        clear();
        if (display) notify("Screen sharing failed for a participant.");
      });
    } catch {
      outgoing.delete(id);
      notify("Could not send your screen to a participant.");
    }
  }
  function receive(call) {
    const id = call.peer;
    incoming.get(id)?.close();
    incoming.set(id, call);
    const clear = () => {
      if (incoming.get(id) !== call) return;
      incoming.delete(id);
      update(id, null);
    };
    call.on("close", clear);
    call.on("error", clear);
    call.on("stream", (stream) => {
      if (incoming.get(id) !== call) return;
      update(id, { stream, name: call.metadata.name || "Guest" });
      stream
        .getVideoTracks()[0]
        ?.addEventListener("ended", clear, { once: true });
    });
    call.answer();
  }
  function remove(id) {
    viewers.delete(id);
    outgoing.get(id)?.close();
    outgoing.delete(id);
    incoming.get(id)?.close();
    incoming.delete(id);
    update(id, null);
  }
  function stop() {
    if (!display) return;
    const stream = display;
    display = null;
    stream.getTracks().forEach((track) => track.stop());
    outgoing.forEach((call) => call.close());
    outgoing.clear();
    update("local", null);
  }
  async function toggle() {
    if (display) return stop();
    if (disposed || picking) return;
    notify("");
    if (!navigator.mediaDevices?.getDisplayMedia) {
      notify("Screen sharing is unavailable here. Try a desktop browser.");
      return;
    }
    picking = true;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: false,
      });
      if (disposed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      display = stream;
      const track = stream.getVideoTracks()[0];
      track.addEventListener(
        "ended",
        () => {
          if (display === stream) stop();
        },
        { once: true },
      );
      if (track.readyState === "ended") return stop();
      update("local", { stream, name });
      viewers.forEach(send);
    } catch (error) {
      stop();
      if (!disposed && error.name !== "AbortError")
        notify(
          error.name === "NotAllowedError"
            ? "Screen sharing cancelled or permission denied."
            : "Could not share your screen. Check screen recording permissions.",
        );
    } finally {
      picking = false;
    }
  }
  function destroy() {
    disposed = true;
    stop();
    incoming.forEach((call) => call.close());
    incoming.clear();
    viewers.clear();
  }
  return { send, receive, remove, toggle, destroy };
}
