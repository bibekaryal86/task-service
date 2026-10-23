import type { Express } from 'express'

export async function mountDocs(app: Express) {
  if (process.env.NODE_ENV !== 'sandbox') {
    app.get(['/docs', '/docs/*splat', '/openapi.json'], (_req, res) => {
      res.status(404).type('text').send(`API docs are not available in the "${process.env.NODE_ENV}" environment.`)
    })
    return
  }

  const [{ default: swaggerUi }, { openApiDocument }] = await Promise.all([
    import('swagger-ui-express'),
    import('./openapi'),
  ])

  app.get('/openapi.json', (_req, res) => res.json(openApiDocument))
  app.use('/docs', swaggerUi.serve, swaggerUi.setup(openApiDocument))
}
