import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useParams,
  useNavigate,
} from "react-router-dom";
import { useEffect, useState } from "react";
import Home from "./pages/Home";
import Room from "./pages/Room";
import Brand from "./Brand";
import { meetingKey, requestTransfer } from "./meetingLock";
import "@fontsource-variable/outfit/index.css";

function MeetingEntry() {
  const { key } = useLocation();
  return <Entry key={key} />;
}

function Entry() {
  const { state } = useLocation();
  const { roomId } = useParams();
  const navigate = useNavigate();
  const [mode, setMode] = useState("checking");
  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    if (mode === "checking") {
      const ready = () => (state?.joined || state?.hostKey ? "join" : "lobby");
      if (!navigator.locks) setMode(ready());
      else
        navigator.locks
          .request(meetingKey(roomId), { ifAvailable: true }, (lock) => {
            if (!cancelled) setMode(lock ? ready() : "prompt");
          })
          .catch(() => {
            if (!cancelled) setMode("lobby");
          });
    }
    if (mode === "moving") {
      requestTransfer(roomId, controller.signal)
        .then(({ name, hostKey, audio, video }) => {
          if (!cancelled)
            navigate(
              "/" + encodeURIComponent(roomId) + "/" + encodeURIComponent(name),
              {
                replace: true,
                state: { joined: true, hostKey, audio, video },
              },
            );
        })
        .catch(() => {
          if (!cancelled) setMode("failed");
        });
    }
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [roomId, state, navigate, mode]);

  if (mode === "join") return <Room />;
  if (mode === "lobby")
    return <Navigate replace to={"/?room=" + encodeURIComponent(roomId)} />;
  if (mode === "checking")
    return <output>Checking for an active meeting…</output>;
  const moving = mode === "moving";
  return (
    <div className="transfer">
      <form onSubmit={(e) => e.preventDefault()}>
        <Brand />
        <h2>Transfer meeting here?</h2>
        <p role="status">
          {mode === "failed"
            ? "The other tab didn’t respond. Try again or return to the lobby."
            : moving
              ? "Transferring your meeting…"
              : "You’re already in this meeting in another tab. Transferring will disconnect that tab and move your call here."}
        </p>
        <button
          type="button"
          className="primary"
          disabled={moving}
          onClick={() => setMode("moving")}
        >
          {moving ? "Transferring…" : "Transfer here"}
        </button>
        <button
          type="button"
          disabled={moving}
          onClick={() => navigate("/", { replace: true })}
        >
          {mode === "failed" ? "Return to lobby" : "Stay in other tab"}
        </button>
      </form>
    </div>
  );
}
export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/:roomId/:userName" element={<MeetingEntry />} />
    </Routes>
  );
}
