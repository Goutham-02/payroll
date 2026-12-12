import { UserService } from '../services/UserService.js';

export class UserController {
  constructor(userService = new UserService()) {
    this.userService = userService;
  }

  list = async (_req, res, next) => {
    try {
      const users = await this.userService.listUsers();
      res.status(200).json({ success: true, data: users });
    } catch (err) {
      next(err);
    }
  };

  create = async (req, res, next) => {
    try {
      const created = await this.userService.createUser(req.auth, req.body);
      res.status(201).json({ success: true, data: created });
    } catch (err) {
      next(err);
    }
  };

  update = async (req, res, next) => {
    try {
      const updated = await this.userService.updateUser(
        req.auth,
        String(req.params.userId),
        req.body,
      );
      res.status(200).json({ success: true, data: updated });
    } catch (err) {
      next(err);
    }
  };
}
