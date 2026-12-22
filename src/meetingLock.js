// Hold the lock for the tab's entire meeting, including media setup.
export async function withMeetingLock(locks, room, start, duplicate, done) {
  const key = meetingKey(room);
  return locks.request(key, { ifAvailable: true }, async (lock) => {
    if (!lock) return duplicate();
    let participantId = crypto.randomUUID();
    try {
      participantId = localStorage.getItem(key) || participantId;
      localStorage.setItem(key, participantId);
    } catch {
      // The room lock still prevents duplicates when storage is disabled.
    }
    start(participantId);
    await done;
  });
}

export const meetingKey = (room) => JSON.stringify(["boom-meet", room]);

export function offerTransfer(room, handoff) {
  const channel = new BroadcastChannel(meetingKey(room));
  channel.onmessage = ({ data }) => {
    if (data?.type !== "transfer") return;
    const reply = new BroadcastChannel(data.reply);
    const details = handoff();
    reply.postMessage(details);
    reply.close();
    channel.close();
  };
  return () => channel.close();
}

export function requestTransfer(room, signal) {
  return new Promise((resolve, reject) => {
    const reply = new BroadcastChannel(crypto.randomUUID());
    const channel = new BroadcastChannel(meetingKey(room));
    function close() {
      clearTimeout(timer);
      reply.close();
      channel.close();
      signal.removeEventListener("abort", cancel);
    }
    function cancel() {
      close();
      reject(new Error("Transfer unavailable"));
    }
    const timer = setTimeout(cancel, 6000);
    signal.addEventListener("abort", cancel);
    reply.onmessage = ({ data }) => {
      close();
      resolve(data);
    };
    channel.postMessage({ type: "transfer", reply: reply.name });
  });
}
