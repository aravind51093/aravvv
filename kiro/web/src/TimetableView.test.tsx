// Validates: Requirements 5.5, 5.6
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TimetableView } from "./TimetableView";

afterEach(cleanup);

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const stub = (timetable: () => Response | Promise<Response>): typeof fetch =>
  (async (url: RequestInfo | URL) => {
    if (String(url).includes("/api/schedule")) return json(404, {});
    return timetable();
  }) as typeof fetch;

describe("TimetableView", () => {
  it("shows 'No timetable is available.' on 404 and renders no periods", async () => {
    render(<TimetableView fetchFn={stub(() => json(404, { reason: "none" }))} />);
    expect(await screen.findByText("No timetable is available.")).toBeTruthy();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Period")).toBeNull();
  });

  it("shows a load error on 500 with no partial data", async () => {
    render(<TimetableView fetchFn={stub(() => json(500, { subjects: [], teachers: [], slots: [] }))} />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The timetable could not be loaded.");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows a load error on network failure with no partial data", async () => {
    render(
      <TimetableView
        fetchFn={stub(() => {
          throw new TypeError("network down");
        })}
      />,
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The timetable could not be loaded.");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("renders the weekly timetable on success", async () => {
    const timetable = {
      subjects: [{ id: "s1", name: "Maths", weeklyLoad: 1, teacherId: "t1" }],
      teachers: [{ id: "t1", name: "Ms Rao" }],
      slots: [{ day: "MON", periodNumber: 1, subjectId: "s1", teacherId: "t1" }],
    };
    render(<TimetableView fetchFn={stub(() => json(200, timetable))} />);
    expect(await screen.findByText("Class X Timetable")).toBeTruthy();
    expect(screen.getByText("Maths")).toBeTruthy();
    expect(screen.getByText("Ms Rao")).toBeTruthy();
    expect(screen.getAllByRole("table")).toHaveLength(5);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
