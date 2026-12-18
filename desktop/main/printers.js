import { powershell } from './powershell.js';

const VIRTUAL_NAME = /pdf|onenote|\bfax\b|xps document writer|document image writer|save as|redmon/i;
const VIRTUAL_PORT = /^(portprompt|file|nul|xpsport|shrfax|cpw\d*|foxit.*|ts\d+):?$|pdf|onenote|redmon|^rpt\d|^[a-z]:\\|\.(pdf|xps|oxps|prn|ps|txt|tif)$/i;
const VIRTUAL_URI = /^(cups-pdf|file|pdf|fax|null):|\/dev\/null/i;

export const isVirtualPrinter = ({ name = '', displayName = '', driver = '', port = '', uri = '' }) =>
  [name, displayName, driver].some((text) => VIRTUAL_NAME.test(text)) || port.split(',').some((p) => VIRTUAL_PORT.test(p.trim())) || VIRTUAL_URI.test(uri);

const GET_PRINTERS =
  'ConvertTo-Json -Compress -InputObject @(Get-Printer | Select-Object Name, DriverName, PortName, KeepPrintedJobs, @{n=\'Status\';e={"$($_.PrinterStatus)"}})';

// Windows printer status flags (Get-Printer PrinterStatus, e.g. "Offline, PaperOut") that stop a job from printing,
// in the words the shop sees. Other flags (Normal, Printing, Busy, PowerSave, TonerLow…) are fine.
const PROBLEMS = [
  [['Paused'], 'is paused'],
  [['Offline', 'NotAvailable', 'ServerUnknown'], 'is offline'],
  [['PaperOut'], 'is out of paper'],
  [['PaperJam'], 'has a paper jam'],
  [['NoToner'], 'is out of toner or ink'],
  [['DoorOpen'], 'has a door open'],
  [['Error', 'UserIntervention', 'PaperProblem', 'OutputBinFull', 'OutOfMemory'], 'needs attention'],
];

export function printerProblem(status = '') {
  const flags = new Set(String(status).split(',').map((f) => f.trim()));
  return PROBLEMS.find(([names]) => names.some((n) => flags.has(n)))?.[1] ?? null;
}

export async function physicalPrinters(found, platform = process.platform, run = powershell) {
  let described;
  if (platform === 'win32') {
    const details = new Map((await run(GET_PRINTERS)).map((p) => [p.Name, p]));
    described = found
      .filter((p) => details.get(p.name)?.DriverName && details.get(p.name)?.PortName)
      .map((p) => {
        const d = details.get(p.name);
        return { name: p.name, displayName: p.displayName, driver: d.DriverName, port: d.PortName, keepsCopies: d.KeepPrintedJobs === true, problem: printerProblem(d.Status) };
      });
  } else {
    described = found.map((p) => ({ name: p.name, displayName: p.displayName, driver: p.options?.['printer-make-and-model'], uri: p.options?.['device-uri'] }));
  }
  return described
    .filter((p) => !isVirtualPrinter(p))
    .map(({ name, displayName, keepsCopies = false, problem = null }) => ({ name, displayName: displayName || name, keepsCopies, problem }));
}
