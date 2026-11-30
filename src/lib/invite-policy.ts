export function isSecretTokenShape(token: string): boolean { return /^[A-Za-z0-9_-]{43}$/.test(token) }
export function shouldMarkRevealed(explicitOpenAction: boolean): boolean { return explicitOpenAction }
export function canEditParticipants(drawStatus: 'pending' | 'running' | 'completed'): boolean { return drawStatus === 'pending' }
export function resultIsScopedToParticipant(requestedParticipantId: string, resultGiverId: string): boolean { return requestedParticipantId === resultGiverId }
