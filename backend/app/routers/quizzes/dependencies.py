from app.dependencies import RoleChecker

allow_manager = RoleChecker(["manager", "admin", "superadmin"])
allow_user = RoleChecker(["apprenant", "manager", "admin", "superadmin"])
allow_assessment_reader = RoleChecker(["manager", "admin", "superadmin"])
