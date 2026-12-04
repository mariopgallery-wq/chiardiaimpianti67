// Shared asynchronous helpers.
function withTimeout(promise, ms = 12000, message = 'La richiesta è scaduta. Controlla la connessione e la configurazione Supabase.') {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

export { withTimeout };
