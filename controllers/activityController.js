import { getContainers } from "../config/db.js";

export const getActivity = async (req, res, next) => {
  try {
    const { resource: user } = await getContainers()
      .users.item(req.user.id, req.user.id)
      .read();

    return res.status(200).json({
      activities: user?.activities || [],
    });
  } catch (error) {
    return next(error);
  }
};
