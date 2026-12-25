import express from "express"
import request from "supertest"

const query = jest.fn()

jest.mock("../../../database/connection", () => ({
  pool: { query: (...args: unknown[]) => query(...args) },
}))

jest.mock("../../../middleware/auth", () => {
  const { authenticateToken } = jest.requireActual("../../../middleware/auth")
  return {
    authenticateToken: (req: express.Request, res: express.Response, next: express.NextFunction) =>
      req.headers["x-test-user"] ? next() : authenticateToken(req, res, next),
  }
})

import analyticsRoutes from "../../../routes/analyticsRoutes"

describe("analytics routes", () => {
  const app = express().use("/api/analytics", analyticsRoutes)

  beforeEach(() => query.mockReset())

  it.each([
    "/rag",
    "/rag/errors",
    "/rag/performance",
    "/rag/timeseries",
    "/pmbok8-domains/3b4f0455-78ba-4b31-836c-5f57ef6cf533",
  ])("requires a login for %s", async (path) => {
    const response = await request(app).get(`/api/analytics${path}`)

    expect(response.status).toBe(401)
    expect(query).not.toHaveBeenCalled()
  })

  it("falls back to the defaults when /rag/errors gets non-numeric parameters", async () => {
    query.mockResolvedValue({ rows: [] })

    const response = await request(app)
      .get("/api/analytics/rag/errors?timeRange=abc&limit=abc")
      .set("x-test-user", "1")

    expect(response.status).toBe(200)
    expect(query).toHaveBeenCalledWith(expect.any(String), [168, 50])
  })
})
