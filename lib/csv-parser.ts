import type { Transaction } from "./types"

function parseCSVText(csv: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let value = ""
  let inQuotes = false

  for (let i = 0; i < csv.length; i++) {
    const char = csv[i]
    const next = csv[i + 1]

    if (char === '"') {
      if (inQuotes && next === '"') {
        value += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (char === "," && !inQuotes) {
      row.push(value.trim())
      value = ""
      continue
    }

    if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") i++
      row.push(value.trim())
      if (row.some((cell) => cell !== "")) rows.push(row)
      row = []
      value = ""
      continue
    }

    value += char
  }

  row.push(value.trim())
  if (row.some((cell) => cell !== "")) rows.push(row)
  return rows
}

function normalizeHeader(value: string): string {
  return value.trim().replace(/^"|"$/g, "").toLowerCase()
}

function toGMT6Date(dateStr: string): Date | undefined {
  if (!dateStr) return undefined
  const parsed = new Date(dateStr)
  if (Number.isNaN(parsed.getTime())) return undefined
  // Source files are commonly exported in GMT+0. Store the dashboard date as GMT+6.
  return new Date(parsed.getTime() + 6 * 60 * 60 * 1000)
}

export async function parseCSV(file: File): Promise<Transaction[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = (event) => {
      try {
        const csv = event.target?.result as string
        const rows = parseCSVText(csv)

        if (rows.length < 2) {
          reject(new Error("CSV file must have at least a header row and one data row"))
          return
        }

        const headers = rows[0].map(normalizeHeader)

        const getColumnIndex = (possibleNames: string[]) => {
          const normalizedNames = possibleNames.map((name) => name.toLowerCase())
          for (const name of normalizedNames) {
            const exactIndex = headers.findIndex((h) => h === name)
            if (exactIndex !== -1) return exactIndex
          }
          for (const name of normalizedNames) {
            const partialIndex = headers.findIndex((h) => h.includes(name))
            if (partialIndex !== -1) return partialIndex
          }
          return -1
        }

        const transactionIdIndex = getColumnIndex(["transactionid", "transaction_id", "id"])
        const merchantOrderIdIndex = getColumnIndex(["merchantorderid", "merchant_order_id", "orderid", "order_id"])
        const pspNameIndex = getColumnIndex(["pspname", "psp_name", "psp", "provider"])
        const countryIndex = getColumnIndex(["country", "country_code"])
        const statusIndex = getColumnIndex(["status", "transaction_status"])
        const amountIndex = getColumnIndex(["merchantamount", "merchant_amount", "amount"])
        const currencyIndex = getColumnIndex(["currency", "currency_code"])
        const dateIndex = getColumnIndex(["processing_date", "processingdate", "date", "timestamp", "created_at"])
        const declineReasonIndex = getColumnIndex(["declinereason", "decline_reason", "reason", "statusreason"])

        const transactions: Transaction[] = []

        for (let i = 1; i < rows.length; i++) {
          const values = rows[i]
          if (!values || values.length === 0) continue

          const transaction: Transaction = {}

          if (transactionIdIndex !== -1) transaction.transactionId = values[transactionIdIndex] || ""
          if (merchantOrderIdIndex !== -1) transaction.merchantOrderId = values[merchantOrderIdIndex] || ""
          if (pspNameIndex !== -1) transaction.pspName = values[pspNameIndex] || "Unknown PSP"
          if (countryIndex !== -1) transaction.country = values[countryIndex] || "Unknown"
          if (statusIndex !== -1) transaction.status = values[statusIndex] || "Unknown"
          if (declineReasonIndex !== -1) transaction.declineReason = values[declineReasonIndex] || ""

          if (amountIndex !== -1) {
            const amount = Number.parseFloat((values[amountIndex] || "").replace(/,/g, ""))
            if (!Number.isNaN(amount)) transaction.merchantAmount = amount
          }

          if (currencyIndex !== -1) transaction.currency = values[currencyIndex] || ""

          if (dateIndex !== -1) {
            const date = toGMT6Date(values[dateIndex] || "")
            if (date) transaction.processing_date = date
          }

          if (transaction.transactionId || transaction.merchantOrderId) {
            transactions.push(transaction)
          }
        }

        resolve(transactions)
      } catch (error) {
        reject(error)
      }
    }

    reader.onerror = () => reject(new Error("Failed to read file"))
    reader.readAsText(file)
  })
}
