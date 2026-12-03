import mongoose from 'mongoose';
import { connectDatabase } from '../config/database.js';
import { User, Brother, Entry } from '../models/index.js';

const normalize = (name) => String(name || 'Brother').trim().normalize('NFKC').replace(/\s+/g, ' ').toLocaleLowerCase('en');
let created = 0;
let reassigned = 0;
try {
  await connectDatabase();
  const users = await User.find({ workspaceId: { $exists: true, $ne: null }, role: { $ne: 'cashier' } })
    .select('_id name workspaceId')
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  for (const user of users) {
    let brother = await Brother.findOne({ workspaceId: user.workspaceId, legacyUserId: user._id }).lean();
    if (!brother) {
      let normalizedName = normalize(user.name);
      if (await Brother.exists({ workspaceId: user.workspaceId, normalizedName })) normalizedName = `${normalizedName}#${String(user._id)}`;
      brother = await Brother.create({
        workspaceId: user.workspaceId,
        name: user.name,
        normalizedName,
        legacyUserId: user._id,
        createdBy: user._id,
        active: true,
      });
      created += 1;
    }
    const result = await Entry.updateMany(
      { userId: { $exists: true }, $or: [{ memberId: user._id }, { memberId: { $exists: false }, userId: user._id }] },
      { $set: { memberId: brother._id } },
    );
    reassigned += result.modifiedCount || 0;
  }
  console.log(`Brother migration complete. Created ${created} brother record(s); reassigned ${reassigned} existing transaction(s).`);
} finally {
  await mongoose.disconnect();
}
