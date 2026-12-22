import { createScreens } from "../screens";
import { MonitorUp, MonitorOff, Maximize } from "lucide-react";
import useChat from "../useChat";
import { withMeetingLock, offerTransfer } from "../meetingLock";
import { useState, useEffect } from "react";
import { useLocation, useParams, useNavigate } from "react-router-dom";
import { Peer } from "peerjs";
import { io } from "socket.io-client";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Hash,
  Users,
} from "lucide-react";
import Brand from "../Brand";
const endpoint =
  import.meta.env.VITE_API_URL || "https://video-chat-api-csly.onrender.com";
function publishMedia(socket, media) {
  if (socket.connected)
    socket.emit("MEDIA_STATE", {
      audio: media.getAudioTracks()[0].enabled,
      video: media.getVideoTracks()[0].enabled,
    });
}

export default function Room() {
  const { roomId, userName } = useParams();
  const { hostKey, audio = true, video = true } = useLocation().state || {};
  const [isHost, setHost] = useState(false);
  const navigate = useNavigate();
  const [members, setMembers] = useState(new Map());
  const [status, setStatus] = useState(
    "Allow camera and microphone access to continue",
  );
  const [session, setSession] = useState(null);
  const { bindChat, button, panel } = useChat(session);
  const [screens, setScreens] = useState(new Map());
  const [shareError, setShareError] = useState("");
  const sharing = screens.has("local");
  const [copy, setCopy] = useState(null);
  useEffect(() => {
    let disposed = false,
      peer,
      socket,
      media;
    let closeTransfer, presentation;
    const remoteMedia = new Map();
    const calls = new Map();
    const stop = (stream) =>
      stream?.getTracks().forEach((track) => track.stop());
    function put(id, name, stream) {
      const state = remoteMedia.get(id) || { audio: true, video: true };
      setMembers((old) => new Map(old).set(id, { name, stream, ...state }));
    }
    function remove(id) {
      presentation?.remove(id);
      const call = calls.get(id);
      calls.delete(id);
      call?.close();
      setMembers((old) => {
        const next = new Map(old);
        next.delete(id);
        return next;
      });
    }
    function watch(call, name) {
      const id = call.peer;
      if (calls.has(id)) remove(id);
      calls.set(id, call);
      call.on("stream", (stream) => {
        if (calls.get(id) === call) {
          put(id, name, stream);
          presentation.send(id);
        }
      });
      const closed = () => {
        if (calls.get(id) === call) remove(id);
      };
      call.on("close", closed);
      call.on("error", closed);
    }
    async function start(participantId) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
          video: true,
        });
        if (disposed) {
          stop(stream);
          return;
        }
        media = stream;
        media.getAudioTracks()[0].enabled = audio;
        media.getVideoTracks()[0].enabled = video;
        setMembers(
          new Map([["local", { name: userName, stream: media, audio, video }]]),
        );
        setStatus("Connecting…");
        peer = new Peer();
        presentation = createScreens(
          peer,
          userName,
          (id, item) => {
            if (disposed) return;
            setScreens((old) => {
              const next = new Map(old);
              if (item) next.set(id, item);
              else next.delete(id);
              return next;
            });
          },
          setShareError,
        );
        peer.on("error", () =>
          setStatus("Call connection failed. Reload to retry."),
        );
        peer.on("call", (call) => {
          if (call.metadata?.kind === "screen")
            return presentation.receive(call);
          watch(call, call.metadata?.name || "Guest");
          call.answer(media);
        });
        peer.on("open", (id) => {
          socket = io(endpoint, { forceNew: true });
          bindChat(socket, id);
          setSession({ socket, id, media, presentation });
          socket.on("connect", () => {
            socket.emit(
              "JOIN_ROOM",
              roomId,
              id,
              userName,
              hostKey,
              participantId,
            );
            publishMedia(socket, media);
            setStatus("");
          });
          socket.on("connect_error", () =>
            setStatus("Meeting server unavailable. Retrying…"),
          );
          socket.on("disconnect", () => {
            setHost(false);
            setStatus("Reconnecting…");
          });
          socket.on("ROOM_ROLE", setHost);
          socket.on("ROOM_ERROR", (code) => {
            if (code === "ALREADY_JOINED") {
              leave();
              navigate("/?room=" + encodeURIComponent(roomId), {
                replace: true,
                state: { duplicate: true },
              });
            } else {
              leave();
              setSession(null);
              setStatus(
                "Unable to join. Leave and check your meeting details.",
              );
            }
          });
          socket.on("MEETING_ENDED", () => {
            leave();
            navigate("/", { replace: true, state: { ended: true } });
          });
          socket.on("USER_CONNECTED", (other, name) =>
            watch(
              peer.call(other, media, { metadata: { name: userName } }),
              name,
            ),
          );
          socket.on("CALL_END", (id) => {
            remoteMedia.delete(id);
            remove(id);
          });
          socket.on("MEDIA_STATE", (id, state) => {
            remoteMedia.set(id, state);
            setMembers((old) => {
              const member = old.get(id);
              return member
                ? new Map(old).set(id, { ...member, ...state })
                : old;
            });
          });
        });
      } catch {
        setStatus(
          "Check camera and microphone permissions, then reload to retry.",
        );
      }
    }
    let release;
    const done = new Promise((resolve) => {
      release = resolve;
    });
    if (navigator.locks) {
      withMeetingLock(
        navigator.locks,
        roomId,
        (participantId) => {
          if (disposed) return;
          closeTransfer = offerTransfer(roomId, () => {
            const details = {
              name: userName,
              hostKey,
              audio: media?.getAudioTracks()[0]?.enabled ?? audio,
              video: media?.getVideoTracks()[0]?.enabled ?? video,
            };
            leave();
            navigate("/", { replace: true, state: { transferred: true } });
            return details;
          });
          start(participantId);
        },
        () => {
          if (!disposed)
            navigate("/?room=" + encodeURIComponent(roomId), {
              replace: true,
              state: { duplicate: true },
            });
        },
        done,
      ).catch(() => {
        if (!disposed)
          setStatus("Unable to check other tabs. Reload to retry.");
      });
    } else {
      setStatus("Use a browser with Web Locks support to join this meeting.");
    }
    function leave() {
      if (disposed) return;
      disposed = true;
      closeTransfer?.();
      if (socket?.connected) socket.emit("CALL_END", roomId, peer.id);
      socket?.removeAllListeners();
      socket?.disconnect();
      presentation?.destroy();
      calls.clear();
      peer?.destroy();
      stop(media);
      release();
    }
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      leave();
    };
  }, [roomId, userName, hostKey, navigate, audio, video, bindChat]);
  function toggle(kind) {
    const track = session.media.getTracks().find((t) => t.kind === kind);
    track.enabled = !track.enabled;
    const enabled = track.enabled;
    setMembers((old) =>
      new Map(old).set("local", { ...old.get("local"), [kind]: enabled }),
    );
    publishMedia(session.socket, session.media);
  }
  async function copyMeetingId() {
    try {
      await navigator.clipboard.writeText(roomId);
      setCopy("id");
      setTimeout(() => setCopy(null), 2000);
    } catch {
      window.prompt("Copy meeting ID", roomId);
    }
  }
  const local = members.get("local");
  return (
    <article>
      <header>
        <Brand />
        <aside>
          <Users />
          {members.size}
          <button onClick={copyMeetingId} aria-live="polite">
            <Hash />
            {copy === "id" ? "ID copied!" : "Copy meeting ID"}
          </button>
        </aside>
      </header>
      <output>
        {shareError ||
          status ||
          (sharing && "You’re sharing your screen") ||
          (members.size === 1
            ? "Waiting for others to join"
            : "Meeting in progress")}
      </output>
      <div className="callBody">
        <div className={screens.size ? "stage presenting" : "stage"}>
          {screens.size > 0 && (
            <div className="presentations">
              {Array.from(screens, ([id, item]) => (
                <figure key={id}>
                  <video
                    autoPlay
                    muted
                    playsInline
                    ref={(el) => {
                      if (el && el.srcObject !== item.stream)
                        el.srcObject = item.stream;
                    }}
                  />
                  <figcaption>
                    {id === "local" ? "Your screen" : item.name + "’s screen"}
                  </figcaption>
                  {document.fullscreenEnabled && (
                    <button
                      className="expandScreen"
                      aria-label="Full screen"
                      onClick={(e) =>
                        e.currentTarget.parentElement
                          .requestFullscreen()
                          .catch(() =>
                            setShareError("Full screen unavailable."),
                          )
                      }
                    >
                      <Maximize />
                    </button>
                  )}
                </figure>
              ))}
            </div>
          )}
          <div
            className="grid"
            style={{ "--cols": Math.ceil(Math.sqrt(members.size || 1)) }}
          >
            {Array.from(members, ([id, m]) => (
              <figure key={id}>
                <video
                  ref={(el) => {
                    if (el && el.srcObject !== m.stream)
                      el.srcObject = m.stream;
                  }}
                  autoPlay
                  playsInline
                  muted={id === "local"}
                  style={{
                    opacity: +m.video,
                    transform: id === "local" ? "scaleX(-1)" : "none",
                  }}
                />
                {!m.video && <b>{m.name[0]?.toUpperCase()}</b>}
                <figcaption>
                  {!m.video && <VideoOff aria-label="Camera off" />}
                  {!m.audio && <MicOff />}
                  {m.name}
                  {id === "local" ? " (You)" : ""}
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
        {panel}
      </div>
      <footer>
        <button
          disabled={!session}
          aria-label={local?.audio ? "Mute" : "Unmute"}
          onClick={() => toggle("audio")}
        >
          {local?.audio ? <Mic /> : <MicOff />}
        </button>
        <button
          disabled={!session}
          aria-label={local?.video ? "Stop video" : "Start video"}
          onClick={() => toggle("video")}
        >
          {local?.video ? <Video /> : <VideoOff />}
        </button>
        <button
          className="shareScreen"
          disabled={!session}
          aria-pressed={sharing}
          title={sharing ? "Stop sharing" : "Share screen"}
          aria-label={sharing ? "Stop sharing" : "Share screen"}
          onClick={() => {
            setShareError("");
            session.presentation.toggle();
          }}
        >
          {sharing ? <MonitorOff /> : <MonitorUp />}
          <span>{sharing ? "Stop sharing" : "Share screen"}</span>
        </button>
        {button}
        <button
          className="primary"
          onClick={() => navigate("/", { replace: true })}
        >
          <PhoneOff />
          Leave
        </button>
        {isHost && (
          <button
            className="endMeeting"
            onClick={() => {
              if (
                window.confirm(
                  "End meeting for everyone? All participants will be disconnected.",
                ) &&
                session.socket.connected
              )
                session.socket.emit("END_MEETING");
            }}
          >
            End meeting for everyone
          </button>
        )}
      </footer>
    </article>
  );
}
