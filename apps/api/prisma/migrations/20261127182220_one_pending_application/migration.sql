-- مستخدم واحد ما بيكون إله أكثر من طلب قيد المراجعة بنفس الوقت.
CREATE UNIQUE INDEX "seller_applications_one_pending_per_user"
  ON "seller_applications" ("user_id") WHERE "status" = 'pending';
