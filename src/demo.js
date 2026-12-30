export const demoContents = {
  "src/services/auth.service.ts": {
    original: `import { verify } from "./token";
import { SessionStore } from "./session-store";

export class AuthService {
  constructor(private store: SessionStore) {}

  async authenticate(token: string) {
    const payload = verify(token);

    if (!payload) {
      throw new Error("Invalid token");
    }

    return this.store.create(payload.userId);
  }
}`,
    modified: `import { verify } from "./token";
import { SessionStore } from "./session-store";
import { logger } from "../utils/logger";

export class AuthService {
  constructor(private store: SessionStore) {}

  async authenticate(token: string) {
    const payload = verify(token, {
      audience: "api",
      issuer: "branchdesk",
    });

    if (!payload) {
      logger.warn("Token verification failed");
      throw new Error("Invalid token");
    }

    return this.store.create(payload.userId);
  }
}`
  },
  "src/config/session.ts": {
    original: 'export const sessionConfig = {\n  timeout: 1800,\n  secure: true,\n};',
    modified: 'export const sessionConfig = {\n  timeout: 3600,\n  secure: true,\n};'
  },
  "src/utils/logger.ts": {
    original: "",
    modified: 'export const logger = {\n  warn: (message: string) => console.warn(message),\n};'
  },
  "package.json": {
    original: '{\n  "name": "atlas-api",\n  "version": "1.0.0"\n}',
    modified: '{\n  "name": "atlas-api",\n  "version": "1.1.0"\n}'
  }
};
export function createDemo() {
  return {
    demo: true, path: "", name: "atlas-api", branch: "feature/auth-refresh",
    branches: ["feature/auth-refresh", "main", "develop", "fix/session-timeout"],
    remotes: ["origin"], aheadBehind: "2\t1",
    changes: [
      {path:"src/services/auth.service.ts",index:" ",work:"M",conflict:false},
      {path:"src/config/session.ts",index:"U",work:"U",conflict:true},
      {path:"src/utils/logger.ts",index:"?",work:"?",conflict:false},
      {path:"package.json",index:"M",work:" ",conflict:false}
    ]
  };
}
export const demoLog = [
  ["a84f2c1","feat: refresh authentication tokens","Marc García","Today"],
  ["c19d8e4","refactor: extract session validation","Ana López","Today"],
  ["7b31f09","fix: handle expired sessions","Marc García","Yesterday"],
  ["e4a108d","Merge branch 'develop' into main","Ana López","Yesterday"],
  ["2f8c3a6","chore: update dependencies","Daniel Ruiz","Dec 26"]
].map(([hash,subject,author,date],i,all)=>({hash,subject,author,date,parents:all[i+1]?.[0]||""}));
