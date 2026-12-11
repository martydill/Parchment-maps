import { dayCount } from "../core/voyage-time.js";
import { OFFICER_AMBITIONS, SPECIALIST_ROSTER } from "../core/specialists.js";
import { detailFactsMarkup } from "./detail-facts.js";

export function renderOfficerCards(
  root,
  {
    specialists,
    day,
    coins,
    portName,
    contracts,
    rewardFor = (contract) => contract.reward,
    onChoose,
    onPlotCourse,
  },
) {
  const document = root.ownerDocument;
  root.replaceChildren();
  const soonest = (destination) =>
    contracts
      .filter(
        (contract) =>
          contract?.destination && contract.destination !== destination,
      )
      .sort((a, b) => a.deadline - b.deadline)[0];
  const pendingOfficer = specialists.officers.find((officer) =>
    ["offered", "accepted"].includes(officer.ambition.status),
  );
  const roster = SPECIALIST_ROSTER.slice().sort(
    (a, b) =>
      Number(b.id === pendingOfficer?.id) - Number(a.id === pendingOfficer?.id),
  );
  for (const definition of roster) {
    const officer = specialists.officers.find(
      (item) => item.id === definition.id,
    );
    const ambition = OFFICER_AMBITIONS[definition.id];
    const request = officer.ambition;
    const card = document.createElement("article");
    card.className = "specialist-card";
    card.dataset.officerId = officer.id;
    // All markup here comes from the fixed roster; saved state is rendered as text.
    card.innerHTML = `<header><span class="specialist-emblem row-only">${definition.emblem}</span><span><h4>${definition.name}</h4><span class="small row-only">${definition.role} · ${definition.origin}</span></span><b class="officer-loyalty row-only">Loyalty ${Math.round(officer.loyalty)}</b></header>${detailFactsMarkup(
      [
        ["Benefit", definition.benefit],
        ["Flaw", definition.flaw],
        ["Ambition", definition.ambition],
        [
          "Ties",
          `${definition.relationship}${officer.events ? ` · ${officer.events} event${officer.events === 1 ? "" : "s"}` : ""}`,
        ],
      ],
    )}`;
    const section = document.createElement("section");
    section.className = "officer-request";
    section.setAttribute("aria-label", `${definition.name}’s personal request`);
    const text = (tag, value, className = "") => {
      const element = document.createElement(tag);
      element.textContent = value;
      element.className = className;
      section.append(element);
      return element;
    };
    const pending = ["offered", "accepted"].includes(request.status);
    if (pending) card.classList.add("officer-has-request");
    // The list row names what the request needs now: an answer, or the
    // promised voyage and its deadline.
    if (request.status === "offered")
      card.dataset.requestSummary = "Request waiting";
    else if (request.status === "accepted")
      card.dataset.requestSummary =
        portName === ambition.destination
          ? "Promise can be kept here"
          : `Promised · ${ambition.destination} by Day ${request.deadline}`;
    const labels = {
      unoffered: "",
      offered: "A personal request",
      accepted: "Your promise",
      completed: "Promise kept · +15 loyalty",
      refused: "Request declined · −8 loyalty",
      failed: "Opportunity lost",
    };
    const status = text("p", labels[request.status], "officer-request-status");
    status.tabIndex = -1;
    if (request.status !== "unoffered") {
      text("h5", ambition.title);
      if (pending) {
        text("p", `“${ambition.request}”`);
        text(
          "p",
          `${ambition.destination} · ${ambition.cost} crowns · due Day ${request.deadline} (${dayCount(Math.max(0, request.deadline - day))} left)`,
          "officer-request-terms",
        );
        text("p", ambition.task, "small");
        // Only a commission bound elsewhere competes for the passage; one
        // to the same port can be delivered on the way.
        const commission = soonest(ambition.destination);
        if (commission)
          text(
            "p",
            `Contract competing for your time: ${commission.destination} by Day ${commission.deadline}, worth ${rewardFor(commission)} crowns.`,
            "small",
          );
      }
      text(
        "p",
        `${request.status === "completed" ? "Ability learned" : "Reward"}: ${ambition.ability} — ${ambition.reward}`,
        "officer-ability",
      );
    }
    const actions = document.createElement("div");
    actions.className = "officer-request-actions";
    const button = (label, action, disabled = false) => {
      const element = document.createElement("button");
      element.type = "button";
      element.className = "parchment";
      element.textContent = label;
      element.disabled = disabled;
      element.onclick = action;
      actions.append(element);
    };
    if (request.status === "offered") {
      text(
        "p",
        "Refuse: −8 loyalty. Leave unanswered: −4. Break an accepted promise: −12. The deadline starts now.",
        "small",
      );
      button("Promise to help", () => onChoose(officer.id, "accept"));
      button("Refuse · −8 loyalty", () => onChoose(officer.id, "refuse"));
    } else if (request.status === "accepted") {
      if (portName === ambition.destination) {
        button(
          `Fulfill promise · ${ambition.cost} crowns`,
          () => onChoose(officer.id, "complete"),
          coins < ambition.cost,
        );
        if (coins < ambition.cost)
          text(
            "p",
            `Need ${ambition.cost - coins} more crown${ambition.cost - coins === 1 ? "" : "s"}. Trade here or return before the deadline.`,
            "small",
          );
      } else
        text(
          "p",
          "Dock at the destination, then open Dock → Officers in the harbor to fulfill your promise. Missing the deadline costs 12 loyalty.",
          "small",
        );
      // Docked at the destination there is no course left to plot.
      if (portName !== ambition.destination)
        button(`Plot course · ${ambition.destination}`, () =>
          onPlotCourse(officer.id),
        );
    }
    section.append(actions);
    // An officer with no request yet shows nothing about requests.
    if (request.status === "unoffered") status.remove();
    if (pending) card.insertBefore(section, card.querySelector("dl"));
    else if (section.children.length > 1 || status.isConnected)
      card.append(section);
    root.append(card);
  }
}
