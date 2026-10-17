import mongoose from 'mongoose'

import { config } from '@/config'
import { MONGODB_DATABASE_NAME } from '@/config/constants'
import { childLogger } from '@/lib/logger'

const log = childLogger('database')

let listenersAttached = false

function attachListeners() {
  if (listenersAttached) return

  mongoose.connection.on('connected', () => log.info('MongoDB connected'))
  mongoose.connection.on('disconnected', () => log.warn('MongoDB disconnected'))
  mongoose.connection.on('reconnected', () => log.info('MongoDB reconnected'))
  mongoose.connection.on('error', (err) => log.error({ err }, 'MongoDB connection error'))

  listenersAttached = true
}

export async function connectDb(): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return
  }
  if (mongoose.connection.readyState === 2) {
    await mongoose.connection.asPromise()
    return
  }

  attachListeners()
  mongoose.set('strictQuery', true)

  try {
    await mongoose.connect(config.mongo.uri, {
      dbName: MONGODB_DATABASE_NAME,
      serverSelectionTimeoutMS: 15_000,
      maxPoolSize: 10,
      autoIndex: false,
      autoCreate: false,
    })
  } catch (err) {
    log.error({ err }, 'MongoDB initial connection failed')
    throw err
  }
}

export async function disconnectDb(): Promise<void> {
  if (mongoose.connection.readyState === 0) return
  await mongoose.disconnect()
  log.info('MongoDB disconnected')
}

export const isDbReady = (): boolean => mongoose.connection.readyState === 1
