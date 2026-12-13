import * as common from 'task-service-common'
import { describe, expect, it } from 'vitest'

import {
  effortOptions,
  instanceStatusOptions,
  jobStatusOptions,
  labelOf,
  leadTimeOptions,
  notificationStatusOptions,
  notificationTypeOptions,
  pickOptions,
  priorityOptions,
  recurrenceOptions,
  toOptions,
} from './enumUtils.ts'

const labels = { low: 'Low', medium: 'Medium', high: 'High' } as const

describe('toOptions', () => {
  it('maps each key to a value/label pair, preserving key order', () => {
    expect(toOptions(labels)).toEqual([
      { value: 'low', label: 'Low' },
      { value: 'medium', label: 'Medium' },
      { value: 'high', label: 'High' },
    ])
  })

  it('returns an empty list for an empty map', () => {
    expect(toOptions({})).toEqual([])
  })
})

describe('pickOptions', () => {
  it('returns only the requested keys, in the requested order', () => {
    expect(pickOptions(labels, ['high', 'low'])).toEqual([
      { value: 'high', label: 'High' },
      { value: 'low', label: 'Low' },
    ])
  })

  it('returns an empty list when no keys are requested', () => {
    expect(pickOptions(labels, [])).toEqual([])
  })
})

describe('labelOf', () => {
  it('returns the label for a known key', () => {
    expect(labelOf(labels, 'medium')).toBe('Medium')
  })

  it('returns the raw key when it is unknown', () => {
    expect(labelOf(labels, 'urgent')).toBe('urgent')
  })

  it.each([null, undefined])('returns the placeholder for %j', (key) => {
    expect(labelOf(labels, key)).toBe('—')
  })

  it('does not resolve inherited object properties', () => {
    expect(labelOf(labels, 'toString')).toBe('toString')
    expect(labelOf(labels, 'constructor')).toBe('constructor')
  })
})

// These guard against the option lists drifting from the shared label maps in task-service-common.
describe.each([
  ['recurrenceOptions', recurrenceOptions, common.recurrenceFrequencies],
  ['priorityOptions', priorityOptions, common.taskPriorities],
  ['effortOptions', effortOptions, common.taskEfforts],
  ['leadTimeOptions', leadTimeOptions, common.leadTimes],
  ['instanceStatusOptions', instanceStatusOptions, common.taskInstanceStatuses],
  ['notificationStatusOptions', notificationStatusOptions, common.notificationStatuses],
  ['notificationTypeOptions', notificationTypeOptions, common.notificationTypes],
  ['jobStatusOptions', jobStatusOptions, common.jobStatus],
])('%s', (_name, options, source) => {
  it('has one option per entry in the source map', () => {
    expect(options.map((o) => o.value)).toEqual(Object.keys(source))
  })

  it('has a non-empty label for every option', () => {
    for (const o of options) expect(o.label).toBeTruthy()
  })
})
