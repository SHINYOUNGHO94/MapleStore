const EOK = 100_000_000
const MAN = 10_000

export function transferShare(amount: number, sourceClaim: number, manual?: number) {
  return manual ?? Math.max(0, Math.min(amount, sourceClaim))
}

export function marketTransfer(amount: number, mine: number, sell: number, buy: number,
  actualPoints?: number, purchasedEok?: number, includePoints = false,
  { saleFee, remaining }: { saleFee?: number; remaining?: number } = {}) {
  const whole = (n: number) => Number.isSafeInteger(n) && n > 0
  if (!whole(amount / EOK) || !whole(sell) || !whole(buy) ||
      !Number.isSafeInteger(mine) || mine < 0 || mine > amount) return null
  const gross = amount / EOK * sell
  // The sale receipt is already net. A confirmed fee can differ from the quoted rate.
  const pointFee = saleFee ?? (actualPoints === undefined ? Math.floor(gross / 100) : gross - actualPoints)
  const points = actualPoints ?? gross - pointFee
  if (!whole(gross) || !whole(points) || !Number.isSafeInteger(pointFee) || pointFee < 0 ||
      pointFee >= gross || !whole(points + pointFee)) return null
  if (remaining !== undefined && (!Number.isSafeInteger(remaining) || remaining < 0 || remaining > points)) return null
  const maxEok = Math.floor((points - (remaining ?? 0)) / buy)
  const quantity = purchasedEok ?? maxEok
  if (!Number.isSafeInteger(quantity) || quantity < 0 || !Number.isSafeInteger(quantity * EOK)) return null
  if (remaining === undefined && quantity > maxEok) return null

  const received = quantity * EOK
  const remainder = remaining ?? points - quantity * buy
  if ((quantity === 0) !== (remainder === points) || quantity > points - remainder) return null
  // Value unspent points once at the destination rate, before splitting ownership.
  const pointValue = Number(BigInt(remainder) * 10000n / BigInt(buy)) * MAN
  const credited = received + (includePoints ? pointValue : 0)
  if (!Number.isSafeInteger(credited)) return null
  const fee = Number(BigInt(pointFee) * 10000n / BigInt(sell)) * MAN
  const proportional = (value: number) =>
    Number(BigInt(value / MAN) * BigInt(mine) / BigInt(amount)) * MAN
  const marketChange = saleFee === undefined && remaining === undefined
    ? Number(BigInt(points) * BigInt(sell - buy) * 10000n / (BigInt(buy) * BigInt(sell))) * MAN
    : received + pointValue - amount + fee
  return {
    points, pointFee, remainder, maxEok, marketChange, fee, received, pointValue, credited,
    oppaFee: proportional(fee), oppaReceived: proportional(credited),
  }
}
