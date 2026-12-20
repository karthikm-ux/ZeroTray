// What the shop sees when the app stops a print it had already sent to Windows (main/spooler.js tamperReason).
export const PRINT_ALERTS = {
  printer_paused: 'was stopped: the printer or the job was paused. It was removed from the Windows queue and the customer was told.',
  printer_offline: 'was stopped: the printer went offline. It was removed from the Windows queue and the customer was told.',
  printer_problem: 'was stopped: the printer reported a problem (paper, toner, door or error). It was removed from the Windows queue and the customer was told.',
  keeps_copies: 'was stopped: the printer was set to keep printed documents. It was removed from the Windows queue and the customer was told.',
  redirected: 'was stopped: the printer was changed to save to a file. It was removed from the Windows queue and the customer was told.',
  spools_to_disk: 'was stopped: the printer’s “Print directly to the printer” setting was turned off, so Windows would save pages to disk. It was removed from the Windows queue and the customer was told.',
  printer_removed: 'was stopped: the printer was removed from Windows. The customer was told.',
  not_started: 'was stopped: the printer did not start printing within a minute. It was removed from the Windows queue and the customer was told.',
  app_closed: 'was stopped because the app was closed before it printed. It was removed from the Windows queue.',
};

export const alertText = (reason) => PRINT_ALERTS[reason] ?? 'was stopped and removed from the Windows queue.';
