import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Catalog, Option, Step } from "@fb/engine";
import { LangContext } from "../../src/i18n/useT.ts";
import { StepView } from "../../src/components/StepView.tsx";
import { fixtureCatalog } from "../fixtures/catalog.ts";

afterEach(cleanup);

const base = fixtureCatalog.options.find((o) => o.id === "assertj") as Option;
const opt = (id: string, group?: string): Option => ({
  ...base,
  id,
  name: id,
  step: "util",
  default: false,
  ...(group ? { group } : {}),
});
const step: Step = {
  id: "util",
  order: 1,
  title: { en: "Utilities", uk: "Утиліти" },
  select: "multi",
  required: false,
  groups: [
    { id: "A", title: { en: "First group", uk: "Перша" } },
    { id: "B", title: { en: "Second group", uk: "Друга" } },
    { id: "C", title: { en: "Empty group", uk: "Порожня" } },
  ],
};
const options = [opt("loose"), opt("b1", "B"), opt("a1", "A"), opt("b2", "B")];
const catalog: Catalog = { ...fixtureCatalog, steps: [step], options };
const states = Object.fromEntries(
  options.map((o) => [o.id, { state: "enabled" as const, warnings: [] }]),
);

function view(s: Step, selected?: string[], extra: { includeExamples?: boolean; learning?: boolean } = {}) {
  return render(
    <LangContext.Provider value="en">
      <StepView
        catalog={{ ...catalog, steps: [s] }}
        step={s}
        chosen={[]}
        states={states}
        headingRef={() => {}}
        onToggle={() => {}}
        onGoToStep={() => {}}
        stepTitle={(id) => id}
        {...(selected ? { selected } : {})}
        {...extra}
      />
    </LangContext.Provider>,
  );
}

describe("StepView groups", () => {
  it("renders one labelled section per non-empty group, in group order, keeping .cards and .card", () => {
    const { container } = view(step);
    const sections = [
      ...container.querySelectorAll<HTMLElement>("section.card-group"),
    ];
    expect(sections.every((s) => s.hasAttribute("aria-labelledby"))).toBe(true);
    expect(
      sections.map(
        (s) => within(s).getByRole("heading", { level: 3 }).textContent,
      ),
    ).toEqual(["First group", "Second group"]);
    expect(screen.queryByText("Empty group")).toBeNull();
    expect(
      sections.map((s) =>
        [...s.querySelectorAll(".card-name")].map((n) => n.textContent),
      ),
    ).toEqual([["a1"], ["b1", "b2"]]);
    for (const s of sections)
      expect(s.querySelector(".cards .card")).not.toBeNull();
    // Ungrouped options come last, under no heading.
    const all = [...container.querySelectorAll(".card-name")].map(
      (n) => n.textContent,
    );
    expect(all).toEqual(["a1", "b1", "b2", "loose"]);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(2);
  });

  it("is unchanged without groups: one .cards container and no h3", () => {
    const plain: Step = { ...step };
    delete plain.groups;
    const { container } = view(plain);
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    expect(container.querySelector("section.card-group")).toBeNull();
    expect(container.querySelectorAll(".cards")).toHaveLength(1);
    expect(
      [...container.querySelectorAll(".card-name")].map((n) => n.textContent),
    ).toEqual(["loose", "b1", "a1", "b2"]);
  });
});

describe("StepView defaults (plan 3d4, R-P4)", () => {
  it("lists the step defaults read-only under their own heading, with no inputs", () => {
    view({
      ...step,
      defaults: [
        { id: "pom", title: { en: "Page Object", uk: "Page Object" }, summary: { en: "One class per page.", uk: "Клас на сторінку." } },
      ],
    });
    const section = screen.getByRole("region", { name: "Always included (1)" });
    expect(within(section).getByText("Included without choosing anything. The options below add to these or replace them.")).toBeTruthy();
    expect(within(section).getByRole("listitem").textContent).toBe("Page Object: One class per page.");
    expect(within(section).queryByRole("checkbox")).toBeNull();
  });

  it("lists the defaults above the option cards", () => {
    const { container } = view({
      ...step,
      defaults: [{ id: "pom", title: { en: "Page Object", uk: "Page Object" }, summary: { en: "x", uk: "x" } }],
    });
    const defaults = container.querySelector(".step-defaults") as Element;
    const firstCard = container.querySelector(".card") as Element;
    expect(defaults.compareDocumentPosition(firstCard) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("lists an item with appliesWhen only while one of its options is chosen", () => {
    const s: Step = {
      ...step,
      defaults: [
        { id: "isolation", title: { en: "Isolation", uk: "Ізоляція" }, summary: { en: "x", uk: "x" } },
        { id: "base", title: { en: "Base Page", uk: "Base Page" }, summary: { en: "x", uk: "x" }, appliesWhen: { anyOf: ["web-a", "web-b"] } },
      ],
    };
    const items = () => screen.getAllByRole("listitem").map((li) => li.textContent);
    view(s, ["api"]);
    expect(items()).toEqual(["Isolation: x"]);
    cleanup();
    view(s, ["api", "web-b"]);
    expect(items()).toEqual(["Isolation: x", "Base Page: x"]);
  });

  it("applies min and examples: an item counts its options only with enough of them, and examples-only ones with examples", () => {
    const x = { en: "x", uk: "x" };
    const s: Step = {
      ...step,
      defaults: [
        { id: "strategy", title: { en: "Strategy", uk: "Strategy" }, summary: x, appliesWhen: { anyOf: ["web-a", "web-b"], min: 2 } },
        { id: "component", title: { en: "Component", uk: "Component" }, summary: x, appliesWhen: { anyOf: ["web-a", "web-b"], examples: true } },
        { id: "base", title: { en: "Base", uk: "Base" }, summary: x, appliesWhen: { anyOf: ["web-a", "web-b"], examples: ["web-b"] } },
      ],
    };
    const items = () => screen.queryAllByRole("listitem").map((li) => li.textContent?.split(":")[0]);
    view(s, ["web-a"]);
    expect(items()).toEqual(["Component", "Base"]);
    cleanup();
    view(s, ["web-a", "web-b"], { includeExamples: false });
    expect(items()).toEqual(["Strategy", "Base"]);
    cleanup();
    view(s, ["web-b"], { includeExamples: false });
    expect(items()).toEqual([]);
  });

  it("collapses a list of four or more items, also in learning mode, with the count in the summary", () => {
    const x = { en: "x", uk: "x" };
    const s: Step = {
      ...step,
      defaults: ["a", "b", "c", "d"].map((id) => ({ id, title: { en: id, uk: id }, summary: x })),
    };
    const { container } = view(s);
    const details = container.querySelector(".step-defaults details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    expect(within(details).getByText("Always included (4)").closest("summary")).not.toBeNull();
    cleanup();
    const learning = view(s, undefined, { learning: true });
    expect((learning.container.querySelector(".step-defaults details") as HTMLDetailsElement).open).toBe(false);
    cleanup();
    const short = view({ ...s, defaults: s.defaults!.slice(0, 3) });
    expect((short.container.querySelector(".step-defaults details") as HTMLDetailsElement).open).toBe(true);
  });

  it("renders nothing extra when the step has no defaults", () => {
    view(step);
    expect(screen.queryByRole("region", { name: /Always included/ })).toBeNull();
  });
});
