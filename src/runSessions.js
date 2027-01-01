export function trackScriptSession(sessions, request, startedAt) {
  const finished = sessions.filter(session => session.script && session.status !== "running");
  const discarded = new Set(finished.slice(0, Math.max(0, finished.length - 15)).map(session => session.id));
  return [
    ...sessions.filter(session => !discarded.has(session.id)),
    {...request, name: request.script, status: "running", startedAt, endedAt: null, code: null}
  ];
}

export function endSession(sessions, id, status, code, endedAt) {
  return sessions.map(session => session.id === id && session.status === "running"
    ? {...session, status, code, endedAt}
    : session);
}
