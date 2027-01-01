// Validates: Requirements 2.3, 2.4, 2.5
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AdminApp } from "./AdminApp";

afterEach(cleanup);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

function stub(postSubjects: Response): typeof fetch {
  return (async (url: RequestInfo | URL, init?: RequestInit) => {
    const u = String(url);
    if (u === "/api/subjects" && init?.method === "POST") return postSubjects;
    return json(404, {});
  }) as typeof fetch;
}

async function submitSubject(fetchFn: typeof fetch, name: string, load: string) {
  render(<AdminApp fetchFn={fetchFn} />);
  fireEvent.change(screen.getByLabelText("Subject name"), { target: { value: name } });
  fireEvent.change(screen.getByLabelText("Weekly load"), { target: { value: load } });
  fireEvent.click(screen.getByRole("button", { name: "Add subject" }));
}

describe("AdminApp validation errors", () => {
  it("shows a duplicate-name error inline", async () => {
    const fetchFn = stub(
      json(400, { error: { code: "DUPLICATE_SUBJECT_NAME", message: "Subject name already exists.", details: {} } }),
    );
    await submitSubject(fetchFn, "Maths", "5");
    const alert = await screen.findByText(/Subject name already exists\./);
    expect(alert.getAttribute("role")).toBe("alert");
  });

  it("shows an invalid weekly load range error with details", async () => {
    const fetchFn = stub(
      json(400, {
        error: {
          code: "INVALID_WEEKLY_LOAD",
          message: "Weekly load must be between 1 and 30.",
          details: { min: 1, max: 30 },
        },
      }),
    );
    await submitSubject(fetchFn, "Maths", "31");
    const alert = await screen.findByText(/Weekly load must be between 1 and 30\./);
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toContain('"max":30');
  });

  it("shows an invalid name length error inline and keeps the entered name", async () => {
    const fetchFn = stub(
      json(400, { error: { code: "INVALID_NAME", message: "Name must be 1 to 50 characters.", details: {} } }),
    );
    await submitSubject(fetchFn, "", "3");
    const alert = await screen.findByText(/Name must be 1 to 50 characters\./);
    expect(alert.getAttribute("role")).toBe("alert");
    await waitFor(() => expect((screen.getByLabelText("Weekly load") as HTMLInputElement).value).toBe("3"));
  });
});
