import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const refreshPostPreview = vi.fn();
vi.mock("@/lib/actions/posts", () => ({ refreshPostPreview: (...a: unknown[]) => refreshPostPreview(...a) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { PreviewFacts, PreviewImage, ResourcePreviewPanel } from "./resource-preview";

describe("resource preview", () => {
  it("keeps the image's shape (16:9 video, 1.91:1 links), crops instead of stretching, and hides a broken image", () => {
    const { container, rerender } = render(<PreviewImage preview={{ type: "youtube", image: "https://i.ytimg.com/vi/x/mqdefault.jpg", youtube: { durationSeconds: 213 } }} />);
    const box = container.firstElementChild as HTMLElement;
    expect(box.style.aspectRatio).toBe("16 / 9");
    expect(container.querySelector("img")!.className).toContain("object-cover");
    expect(screen.getByText("3:33")).toBeTruthy();
    rerender(<PreviewImage preview={{ type: "article", image: "https://cdn.example.com/a.png" }} />);
    expect((container.firstElementChild as HTMLElement).style.aspectRatio).toBe("1.91 / 1");
    fireEvent.error(container.querySelector("img")!);
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows type facts once (the duration lives on the thumbnail)", () => {
    const { container, rerender } = render(<PreviewFacts preview={{ type: "youtube", image: "https://i.ytimg.com/x.jpg", youtube: { channel: "Rick Astley", durationSeconds: 213 } }} host="youtube.com" />);
    expect(container.textContent).toBe("Rick Astley");
    rerender(<PreviewFacts preview={{ type: "github", github: { owner: "a", repo: "b", language: "Go", stars: 1200 } }} host="github.com" />);
    expect(container.textContent).toBe("a/b · Go · ★ 1.2K");
  });

  it("LinkedIn items never get a preview or a fetch", () => {
    const { container } = render(<ResourcePreviewPanel postId="p" preview={null} fetchedAt={null} host="www.linkedin.com" userTitle="T" isLinkedIn canEdit />);
    expect(container.innerHTML).toBe("");
    expect(refreshPostPreview).not.toHaveBeenCalled();
  });

  it("an older item fetches its preview once when opened, and shows the page's own title", async () => {
    refreshPostPreview.mockResolvedValueOnce({ ok: true, data: { preview: { type: "article", title: "The page's title", description: "What it's about" } } });
    render(<ResourcePreviewPanel postId="p1" preview={null} fetchedAt={null} host="example.com" userTitle="My title" isLinkedIn={false} canEdit />);
    expect(await screen.findByText("The page's title")).toBeTruthy();
    expect(screen.getByText("What it's about")).toBeTruthy();
    expect(refreshPostPreview).toHaveBeenCalledTimes(1);
    expect(refreshPostPreview).toHaveBeenCalledWith("p1");
  });
});
