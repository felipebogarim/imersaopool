// Dados FICTÍCIOS compartilhados pelos testes do proxy.
export const EMPRESA = "11111111-1111-4111-8111-111111111111";
export const OUTRA = "22222222-2222-4222-8222-222222222222";
export const REP_OK = "aaaaaaaa-0000-4000-8000-000000000001";
export const REP_OUTRA = "bbbbbbbb-0000-4000-8000-000000000002";
export const UPLOAD_OK = "aaaaaaaa-0000-4000-8000-0000000000a1";
export const SEGREDO = "sb_secret_FICTICIO_nao_usar_0123456789abcdefghijkl";
export const TOKEN = "tok_backend_ficticio_0123456789abcdefghijklmnop";
export const PUBLICA = "sb_publishable_FICTICIA_0123456789";
export const USUARIO = "homologacao@exemplo.test";
export const SUB = "cccccccc-0000-4000-8000-000000000003";

export const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
export const jwt = (p: object) => `${b64({ alg: "HS256" })}.${b64(p)}.assinatura`;
export const JWT_OK = jwt({ role: "authenticated", email: USUARIO, sub: SUB });
