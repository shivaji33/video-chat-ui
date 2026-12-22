import { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  CircleHelp,
  UserRound,
  Hash,
  ArrowRight,
  Plus,
  Video,
  X,
  CheckCircle2,
} from "lucide-react";
import Brand from "../Brand";
import friends from "../friends.svg";
export default function Home() {
  const [params] = useSearchParams();
  const [id, setId] = useState(params.get("room") || "");
  const [name, setName] = useState("");
  const [host, setHost] = useState(false);
  const [now, setNow] = useState(new Date());
  const help = useRef();
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(timer);
  }, []);
  function submit(e) {
    e.preventDefault();
    const room = host ? crypto.randomUUID() : id.trim();
    navigate(
      "/" + encodeURIComponent(room) + "/" + encodeURIComponent(name.trim()),
      { state: host ? { hostKey: crypto.randomUUID() } : { joined: true } },
    );
  }
  return (
    <>
      <header>
        <Brand />
        <aside>
          {now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} ·{" "}
          {now.toLocaleDateString("en-US", {
            weekday: "short",
            month: "short",
            day: "numeric",
          })}
          <button
            aria-label="Meeting help"
            onClick={() => help.current.showModal()}
          >
            <CircleHelp />
          </button>
        </aside>
      </header>
      {location.state?.transferred && (
        <div className="ended" role="status">
          Meeting transferred to the other tab.
        </div>
      )}
      {location.state?.ended && (
        <div className="ended" role="status">
          The host ended the meeting.
        </div>
      )}
      {location.state?.duplicate && (
        <div className="ended" role="status">
          You’re already in this meeting in another tab. Return to that tab or
          leave there first.
        </div>
      )}
      <main>
        <section>
          <img src={friends} alt="" />
          <h1>
            Come together<span>.</span>
          </h1>
          <p>
            Simple video calls, right in your browser.
            <br />
            No downloads or sign-ups needed.
          </p>
        </section>
        <form onSubmit={submit}>
          <nav>
            {["Join meeting", "Host meeting"].map((text, i) => (
              <button
                type="button"
                key={text}
                aria-pressed={host === !!i}
                onClick={() => setHost(!!i)}
              >
                {i ? <Plus /> : <Video />}
                {text}
              </button>
            ))}
          </nav>
          <label>
            Your name
            <div>
              <UserRound />
              <input
                required
                maxLength={48}
                autoComplete="name"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
          </label>
          {!host && (
            <label>
              Meeting ID
              <div>
                <Hash />
                <input
                  required
                  placeholder="Enter meeting ID"
                  value={id}
                  onChange={(e) => setId(e.target.value)}
                />
              </div>
            </label>
          )}
          {host && (
            <p>
              Start a meeting, then copy the meeting ID to share with others.
            </p>
          )}
          <button
            className="primary"
            disabled={!name.trim() || (!host && !id.trim())}
          >
            {host ? "Start meeting" : "Join meeting"}
            <ArrowRight />
          </button>
          <small>
            <CheckCircle2 />
            Free to use, no account required
          </small>
        </form>
      </main>
      <dialog ref={help} aria-label="Meeting help">
        <button aria-label="Close" onClick={() => help.current.close()}>
          <X />
        </button>
        <h2>Meeting help</h2>
        <p>
          To join, enter your name and the meeting ID from your host. An invite
          link fills in the ID for you.
        </p>
        <p>
          To host, select Host meeting and enter your name. Allow microphone and
          camera access when prompted, then share your meeting ID.
        </p>
      </dialog>
    </>
  );
}
