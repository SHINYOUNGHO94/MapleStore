const EOK = 100_000_000
const MAN = 10_000

export function transferShare(amount: number, sourceClaim: number, manual?: number) {
  return manual ?? Math.max(0, Math.min(amount, sourceClaim))
}

export function marketTransfer(amount: number, mine: number, sell: number, buy: number,
  actualPoints?: number, purchasedEok?: number, includePoints = false) {
  const whole = (n: number) => Number.isSafeInteger(n) && n > 0
  if (!whole(amount / EOK) || !whole(sell) || !whole(buy) ||
      !Number.isSafeInteger(mine) || mine < 0 || mine > amount) return null
  const gross = amount / EOK * sell
  const points = actualPoints ?? gross - Math.floor(gross / 100)
  if (!whole(gross) || !whole(points) || points > gross) return null
  const maxEok = Math.floor(points / buy)
  const quantity = purchasedEok ?? maxEok
  if (!Number.isSafeInteger(quantity) || quantity < 0 || quantity > maxEok || !Number.isSafeInteger(maxEok * EOK)) return null

  const received = quantity * EOK
  const remainder = points - quantity * buy
  const pointFee = gross - points
  // Value unspent points once at the destination rate, before splitting ownership.
  const pointValue = Number(BigInt(remainder) * 10000n / BigInt(buy)) * MAN
  const credited = received + (includePoints ? pointValue : 0)
  if (!Number.isSafeInteger(credited)) return null
  const fee = Number(BigInt(pointFee) * 10000n / BigInt(sell)) * MAN
  const proportional = (value: number) =>
    Number(BigInt(value / MAN) * BigInt(mine) / BigInt(amount)) * MAN
  const marketChange = Number(BigInt(points) * BigInt(sell - buy) * 10000n / (BigInt(buy) * BigInt(sell))) * MAN
  return {
    points, pointFee, remainder, maxEok, marketChange, fee, received, pointValue, credited,
    oppaFee: proportional(fee), oppaReceived: proportional(credited),
  }
}
