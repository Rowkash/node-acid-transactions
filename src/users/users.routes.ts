import { FastifyInstance } from 'fastify';

import { UserController } from '@/users/users.controller';

export class UsersRoutes {
  constructor(private readonly controller: UserController) {}

  register(app: FastifyInstance) {
    app.register(
      (router) => {
        router.get('/', (req, reply) => this.controller.getUsers(req, reply));
        router.post('/generate', (req, reply) =>
          this.controller.generate(req, reply),
        );
      },
      {
        prefix: '/users',
      },
    );
  }
}
