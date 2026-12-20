import { describe, expect, it } from 'vitest';
import { physicalPrinters, printerProblem } from './printers.js';

const names = (list) => list.map((p) => p.name);
const windows = (details) =>
  physicalPrinters(details.map((d) => ({ name: d.Name, displayName: d.Name })), 'win32', async () => details).then(names);

describe('physicalPrinters', () => {
  it('keeps real printers, including ones whose drivers mention XPS', async () => {
    const real = [
      { Name: 'HP LaserJet Pro', DriverName: 'HP Universal Printing PCL 6', PortName: 'USB001' },
      { Name: 'Counter', DriverName: 'Canon Generic Plus UFR II V4 XPS Class', PortName: '192.168.1.40' },
      { Name: '\\\\SHOP-PC\\Epson L3150', DriverName: 'EPSON L3150 Series', PortName: 'WSD-7f3a' },
      { Name: 'Old dot matrix', DriverName: 'EPSON LQ-310', PortName: 'LPT1:' },
    ];
    expect(await windows(real)).toEqual(real.map((p) => p.Name));
  });

  it('hides every virtual printer, even when it was renamed', async () => {
    const virtual = [
      { Name: 'Microsoft Print to PDF', DriverName: 'Microsoft Print To PDF', PortName: 'PORTPROMPT:' },
      { Name: 'HP LaserJet 1020', DriverName: 'Microsoft Print To PDF', PortName: 'PORTPROMPT:' },
      { Name: 'Canon', DriverName: 'HP Universal Printing PCL 6', PortName: 'FILE:' },
      { Name: 'Brother', DriverName: 'Generic / Text Only', PortName: 'C:\\out\\job.prn' },
      { Name: 'Shop', DriverName: 'HP Universal Printing PS', PortName: 'USB001,nul:' },
      { Name: 'Remote', DriverName: 'Remote Desktop Easy Print', PortName: 'TS001' },
      { Name: 'Microsoft XPS Document Writer', DriverName: 'Microsoft XPS Document Writer v4', PortName: 'PORTPROMPT:' },
      { Name: 'OneNote (Desktop)', DriverName: 'Send to Microsoft OneNote 16 Driver', PortName: 'nul:' },
      { Name: 'Fax', DriverName: 'Microsoft Shared Fax Driver', PortName: 'SHRFAX:' },
    ];
    expect(await windows(virtual)).toEqual([]);
  });

  it('marks a printer that Windows tells to keep printed documents', async () => {
    const details = [false, true].map((KeepPrintedJobs, i) => ({ Name: `HP ${i}`, DriverName: 'HP PCL 6', PortName: 'USB001', KeepPrintedJobs }));
    const found = details.map((d) => ({ name: d.Name, displayName: d.Name }));
    expect((await physicalPrinters(found, 'win32', async () => details)).map((p) => p.keepsCopies)).toEqual([false, true]);
  });

  it('reports whether Windows prints directly or first saves jobs to disk', async () => {
    const details = [true, false, undefined].map((Direct, i) => ({ Name: `HP ${i}`, DriverName: 'HP PCL 6', PortName: 'USB001', Direct }));
    const found = details.map((d) => ({ name: d.Name, displayName: d.Name }));
    expect((await physicalPrinters(found, 'win32', async () => details)).map((p) => p.direct)).toEqual([true, false, false]);
  });

  it('has nothing to require outside Windows', async () => {
    expect((await physicalPrinters([{ name: 'cups-hp', options: { 'device-uri': 'usb://HP' } }], 'linux')).map((p) => p.direct)).toEqual([true]);
  });

  it('hides a printer Windows gives no details for, and fails if details cannot be read', async () => {
    const found = [{ name: 'Mystery', displayName: 'Mystery' }];
    expect(await physicalPrinters(found, 'win32', async () => [])).toEqual([]);
    await expect(physicalPrinters(found, 'win32', async () => Promise.reject(new Error('blocked')))).rejects.toThrow('blocked');
  });

  it('reports what Windows says is wrong with each printer', async () => {
    const details = ['Normal', 'Paused', 'Offline, PaperOut', 'TonerLow', undefined].map((Status, i) => ({ Name: `HP ${i}`, DriverName: 'HP PCL 6', PortName: 'USB001', Status }));
    const found = details.map((d) => ({ name: d.Name, displayName: d.Name }));
    expect((await physicalPrinters(found, 'win32', async () => details)).map((p) => p.problem)).toEqual([null, 'is paused', 'is offline', null, null]);
  });
});

describe('printerProblem', () => {
  it('names the problem that stops printing, and ignores harmless states', () => {
    expect(printerProblem('PaperJam')).toBe('has a paper jam');
    expect(printerProblem('Error, DoorOpen')).toBe('has a door open');
    expect(printerProblem('Printing')).toBeNull();
    expect(printerProblem('PowerSave')).toBeNull();
    expect(printerProblem('')).toBeNull();
  });
});
