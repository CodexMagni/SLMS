import { localDate, type ISODate } from './calendar'

/** Today: the real date on this device, read when the app loads. */
export const TODAY: ISODate = localDate()
