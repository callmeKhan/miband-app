export function t(id:string): string {
  return ({errHex:'AuthKey phải ở dạng hex.',errWrongKey:'Band không xác nhận AuthKey này.',errAuthKeyLen:'Cần AuthKey gồm 32 ký tự hex.'} as Record<string,string>)[id] ?? id;
}
