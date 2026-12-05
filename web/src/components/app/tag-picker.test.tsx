import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";

const createTag = vi.fn();
vi.mock("@/server/actions/tags", () => ({ createTag: (...args: unknown[]) => createTag(...args) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { TagPicker } from "./tag-picker";

const TAGS = [
  { id: "t1", name: "leadership", color: "blue" },
  { id: "t2", name: "ai", color: "violet" },
];

function Harness({ initial = [] as string[] }) {
  const [value, setValue] = useState(initial);
  const [tags, setTags] = useState(TAGS);
  return (
    <>
      <TagPicker allTags={tags} value={value} onChange={setValue} onTagCreated={(t) => setTags((p) => [...p, t])} />
      <output data-testid="value">{value.join(",")}</output>
    </>
  );
}

describe("TagPicker", () => {
  it("filters existing tags and selects with Enter", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole("combobox"), "lead");
    expect(screen.getByRole("option", { name: /#leadership/ })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: /#ai/ })).not.toBeInTheDocument();
    await user.keyboard("{Enter}");
    expect(screen.getByTestId("value")).toHaveTextContent("t1");
  });

  it("creates a new tag when none matches", async () => {
    createTag.mockResolvedValueOnce({ ok: true, data: { id: "t3", name: "rust", color: "slate" } });
    const user = userEvent.setup();
    render(<Harness />);
    await user.type(screen.getByRole("combobox"), "rust{Enter}");
    expect(createTag).toHaveBeenCalledWith({ name: "rust" });
    expect(await screen.findByText("#rust")).toBeInTheDocument();
    expect(screen.getByTestId("value")).toHaveTextContent("t3");
  });

  it("removes the last tag with Backspace on an empty input", async () => {
    const user = userEvent.setup();
    render(<Harness initial={["t1", "t2"]} />);
    await user.click(screen.getByRole("combobox"));
    await user.keyboard("{Backspace}");
    expect(screen.getByTestId("value")).toHaveTextContent(/^t1$/);
  });
});
