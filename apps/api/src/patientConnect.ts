import { setDefaultAutoSelectFamilyAttemptTimeout } from 'node:net'

// Node gives each database address only 250 ms to answer. Neon can be slower than that from far away,
// so every address "times out". Import this before connecting.
setDefaultAutoSelectFamilyAttemptTimeout(5000)
