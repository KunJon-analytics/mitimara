# MitiMara

A decentralized tree-planting and verification platform on Pi Network where participants plant trees, verify plantings, report fraudulent trees, and earn ecosystem and Pi rewards.

## Language

**Pi Identity**:
The verified Pi Network identity (unique Pi ID and username) attested by Pi Platform for a caller's credential.
_Avoid_: AuthResult user, UserDTO, client-supplied user

**User**:
A persisted MitiMara participant linked one-to-one with a **Pi Identity** who can plant trees, verify trees, create or join local bounties, and hold ecosystem or policing points.
_Avoid_: Account, pioneer, member, currentUser

**Session**:
The client-visible authentication state for a signed-in **User**, including whether that **User** holds the **Admin** role.
_Avoid_: Login state, token state

**Admin**:
A **User** authorized to resolve tree reports and adjust participant points.
_Avoid_: Moderator, staff, operator
