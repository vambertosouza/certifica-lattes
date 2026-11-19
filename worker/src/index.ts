/** Ponto de entrada do Worker. A lógica fica em handler.ts (testada à parte). */
import { handle, type Env } from './handler';
export default { fetch: (req: Request, env: Env) => handle(req, env) } satisfies ExportedHandler<Env>;
