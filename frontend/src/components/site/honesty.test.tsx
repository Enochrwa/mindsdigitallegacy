import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ContactDetails } from "./ContactDetails";
import { ExampleCard } from "./ExampleCard";
import { StatusBadge } from "./StatusBadge";
import { EXAMPLE_LABEL, projects } from "@/lib/content";

describe("portfolio cards (G1)", () => {
  it("labels every example as illustrative", () => {
    const { container } = render(
      <>
        {projects.map((p) => (
          <ExampleCard key={p.title} project={p} />
        ))}
      </>,
    );
    expect(screen.getAllByText(EXAMPLE_LABEL)).toHaveLength(projects.length);
    expect(container.querySelectorAll("article")).toHaveLength(projects.length);
  });
});

describe("status badge (G3)", () => {
  it("renders the label for each status", () => {
    render(
      <>
        <StatusBadge status="open" />
        <StatusBadge status="pilot" />
        <StatusBadge status="soon" />
      </>,
    );
    for (const t of ["Open now", "Pilot", "Coming soon"])
      expect(screen.getByText(t)).toBeInTheDocument();
  });
});

describe("contact details (G4)", () => {
  it("shows only confirmed details by default (location and the official email), never a placeholder", () => {
    const { container } = render(<ContactDetails />);
    expect(screen.getByText("Kigali, Rwanda")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "info@mindsdigitallegacy.co.rw" })).toHaveAttribute(
      "href",
      "mailto:info@mindsdigitallegacy.co.rw",
    );
    expect(container.querySelectorAll("dt")).toHaveLength(2);
    expect(screen.queryByText("Telephone")).toBeNull();
  });

  it("links email and telephone when they are set", () => {
    render(
      <ContactDetails
        contact={{ location: "Kigali", email: "hi@mdl.rw", phone: "+250 788 000 000" }}
      />,
    );
    expect(screen.getByRole("link", { name: "hi@mdl.rw" })).toHaveAttribute(
      "href",
      "mailto:hi@mdl.rw",
    );
    expect(screen.getByRole("link", { name: "+250 788 000 000" })).toHaveAttribute(
      "href",
      "tel:+250788000000",
    );
  });
});
