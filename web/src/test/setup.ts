import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup } from "@testing-library/react";

// Vitest globals are off, so Testing Library can't auto-register its cleanup.
afterEach(() => cleanup());

// "server-only" throws when imported outside a React Server environment.
vi.mock("server-only", () => ({}));
