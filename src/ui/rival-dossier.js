// The Rivals card in the Ledger's Relations tab: one card per house with standing, the stage of the
// captain's personal arc, their latest sighting, and any decision awaiting the
// player (a challenge, a merger offer, or whispers to answer in this port).
export function renderRivalDossier(
  root,
  {
    captains,
    state,
    day,
    currentPortName,
    arcSummary,
    relationshipLabel,
    activeRumors,
    mergerCost,
    coins,
    onMerge,
    onAnswerRumor,
    rumorCost,
  },
) {
  if (!root) return;
  root.replaceChildren();
  const rumorsHere = currentPortName
    ? activeRumors(state, currentPortName, day)
    : [];
  for (const rival of captains) {
    const standing = state.captains[rival.id];
    const arc = arcSummary(state, rival.id);
    const card = document.createElement("article");
    card.className = `rival-card rival-stage-${arc.stage}${arc.outcome ? ` rival-outcome-${arc.outcome}` : ""}`;
    const head = document.createElement("div");
    head.className = "rival-card-head";
    const title = document.createElement("h4");
    title.textContent = rival.captain;
    const tag = document.createElement("span");
    tag.className = "contract-tag";
    tag.textContent = arc.outcome ? outcomeLabel(arc.outcome) : arc.stageLabel;
    head.append(title, tag);
    const meta = document.createElement("p");
    meta.className = "small";
    meta.textContent = `${rival.house} · ${rival.vessel} · ${rival.style} · ${relationshipLabel(standing.relationship)} (${standing.relationship >= 0 ? "+" : ""}${Math.round(standing.relationship)})`;
    const story = document.createElement("p");
    story.textContent = arc.line;
    const progress = document.createElement("div");
    progress.className = "rival-arc-track";
    progress.setAttribute("aria-label", `Arc stage ${arc.stage + 1} of 4`);
    for (let i = 0; i < 4; i++) {
      const pip = document.createElement("i");
      if (i <= arc.stage) pip.className = "reached";
      progress.append(pip);
    }
    card.append(head, meta, progress, story);
    const sighting = standing.sighting;
    if (sighting && sighting.day <= day) {
      const seen = document.createElement("p");
      seen.className = "small rival-sighting-line";
      const age = day - sighting.day;
      seen.textContent = `Last sighted ${age === 0 ? "today" : `${age} day${age === 1 ? "" : "s"} ago`}${sighting.place ? ` · ${sighting.place}` : ""}: ${sighting.line}`;
      card.append(seen);
    }
    const actions = document.createElement("div");
    actions.className = "rival-actions";
    if (arc.path === "merger" && !arc.outcome) {
      const cost = mergerCost(state, rival.id);
      const merge = document.createElement("button");
      merge.type = "button";
      merge.className = "parchment";
      merge.textContent = `Accept merger · ${cost} crowns`;
      merge.disabled = coins < cost;
      merge.onclick = () => onMerge(rival.id);
      actions.append(merge);
    }
    if (rumorsHere.some((rumor) => rumor.rivalId === rival.id)) {
      const answer = document.createElement("button");
      answer.type = "button";
      answer.className = "parchment";
      answer.textContent = `Answer the whispers · ${rumorCost} crowns`;
      answer.disabled = coins < rumorCost;
      answer.onclick = () => onAnswerRumor(rival.id);
      actions.append(answer);
    }
    if (actions.childElementCount) card.append(actions);
    root.append(card);
  }
}

function outcomeLabel(outcome) {
  return (
    {
      "duel-won": "Duel won",
      "duel-lost": "Duel lost",
      merged: "Merged",
      betrayed: "Betrayed you",
    }[outcome] || outcome
  );
}
