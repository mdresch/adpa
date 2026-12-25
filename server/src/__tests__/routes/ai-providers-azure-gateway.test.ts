import express from 'express'
import request from 'supertest'
import aiProvidersRouter from '../../routes/ai-providers'
import { pool } from '../../database/connection'

jest.mock('../../database/connection', () => ({
  pool: {
    query: jest.fn(),
  },
}))

jest.mock('../../middleware/auth', () => ({
  authenticateToken: (_req: any, _res: any, next: any) => next(),
  requirePermission: () => (_req: any, _res: any, next: any) => next(),
}))

jest.mock('../../services/aiProviderService', () => ({
  aiProviderService: {
    initialize: jest.fn().mockResolvedValue(undefined),
    testProvider: jest.fn().mockResolvedValue(true),
    getActiveProviders: jest.fn().mockReturnValue([]),
  },
}))

describe('US-01: Azure AI Gateway provider configuration', () => {
  const app = express()
  app.use(express.json())
  app.use('/api/ai-providers', aiProvidersRouter)

  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('accepts azure-ai-gateway in POST /api/ai-providers', async () => {
    ;(pool.query as jest.Mock)
      .mockResolvedValueOnce({ rows: [] }) // existingProvider check
      .mockResolvedValueOnce({
        rows: [
          {
            id: 'gw-1',
            name: 'azure-gw-prod',
            provider_type: 'azure-ai-gateway',
            is_active: true,
          },
        ],
      })

    const res = await request(app)
      .post('/api/ai-providers')
      .send({
        name: 'azure-gw-prod',
        provider_type: 'azure-ai-gateway',
        api_key: 'apim-sub-key-123',
        configuration: {
          endpoint: 'https://my-apim.azure-api.net/openai',
          auth_mode: 'subscription_key',
        },
      })

    expect(res.status).toBe(201)
    expect(res.body.provider.provider_type).toBe('azure-ai-gateway')
  })

  it('tests azure-ai-gateway via POST /api/ai-providers/:name/test', async () => {
    const res = await request(app).post('/api/ai-providers/azure-gw-prod/test')
    expect(res.status).toBe(200)
  })
})
