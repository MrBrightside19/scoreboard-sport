import { describe, expect, it } from 'vitest'
import {
  arePenaltiesFrozen,
  interpolatePenaltyTime,
  parseTimeToSeconds,
} from '@/utils/clock'

const UPDATED_AT = '2026-10-15T21:00:00.000Z'
const T0 = Date.parse(UPDATED_AT)

describe('arePenaltiesFrozen', () => {
  it('congela en pausa o con el periodo en 00:00', () => {
    expect(arePenaltiesFrozen(true, '10:00')).toBe(true)
    expect(arePenaltiesFrozen(false, '00:00')).toBe(true)
    expect(arePenaltiesFrozen(false, '10:00')).toBe(false)
  })
})

describe('interpolatePenaltyTime', () => {
  it('no mueve el reloj si el partido está pausado', () => {
    expect(
      interpolatePenaltyTime('01:30', true, UPDATED_AT, '10:00', T0 + 20_000),
    ).toBe('01:30')
  })

  it('cuenta atrás solo el tiempo de juego transcurrido', () => {
    expect(
      interpolatePenaltyTime('01:30', false, UPDATED_AT, '10:00', T0 + 15_000),
    ).toBe('01:15')
  })

  it('no sigue bajando más allá del tiempo que queda de periodo', () => {
    expect(
      interpolatePenaltyTime('01:30', false, UPDATED_AT, '00:08', T0 + 20_000),
    ).toBe('01:22')
  })

  it('llega a 00:00 sin valores negativos', () => {
    expect(
      interpolatePenaltyTime('00:05', false, UPDATED_AT, '10:00', T0 + 12_000),
    ).toBe('00:00')
  })

  it('congela al terminar el periodo aunque el wall-clock siga', () => {
    expect(
      interpolatePenaltyTime('00:40', false, UPDATED_AT, '00:00', T0 + 30_000),
    ).toBe('00:40')
  })
})

describe('parseTimeToSeconds', () => {
  it('entiende mm:ss de penalidad', () => {
    expect(parseTimeToSeconds('01:30')).toBe(90)
    expect(parseTimeToSeconds('00:00')).toBe(0)
  })
})
