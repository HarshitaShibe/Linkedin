import { describe, expect, it } from "vitest";
import { assignableRoles, canManageMember, workspaceInputSchema } from "./workspaces";

describe("workspace roles (mirror the database rules)", () => {
  it("owners give any non-owner role; admins only editor/viewer; others none", () => {
    expect(assignableRoles("owner")).toEqual(["admin", "editor", "viewer"]);
    expect(assignableRoles("admin")).toEqual(["editor", "viewer"]);
    expect(assignableRoles("editor")).toEqual([]);
    expect(assignableRoles("viewer")).toEqual([]);
  });
  it("who can manage whom", () => {
    expect(canManageMember("owner", "admin")).toBe(true);
    expect(canManageMember("owner", "owner")).toBe(false);
    expect(canManageMember("admin", "admin")).toBe(false);
    expect(canManageMember("admin", "viewer")).toBe(true);
    expect(canManageMember("editor", "viewer")).toBe(false);
  });
  it("validates workspace details", () => {
    expect(workspaceInputSchema.parse({ name: "  Lab ", kind: "research", description: "" })).toEqual({ name: "Lab", kind: "research", description: null });
    expect(workspaceInputSchema.safeParse({ name: " ", kind: "team" }).success).toBe(false);
    expect(workspaceInputSchema.safeParse({ name: "x", kind: "personal" }).success).toBe(false);
  });
});
