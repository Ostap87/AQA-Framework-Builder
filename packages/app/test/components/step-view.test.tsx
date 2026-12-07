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

function view(s: Step) {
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
    const section = screen.getByRole("region", { name: "Always included" });
    expect(within(section).getByRole("listitem").textContent).toBe("Page Object: One class per page.");
    expect(within(section).queryByRole("checkbox")).toBeNull();
  });

  it("renders nothing extra when the step has no defaults", () => {
    view(step);
    expect(screen.queryByText("Always included")).toBeNull();
  });
});
