package com.runelitepip.companion;

final class StatusTracker
{
	static final int COMBAT_TICKS = 8;
	static final int MS_PER_CLIENT_TICK = 20;
	// Three seconds bridges the short gaps between skilling and combat animations.
	static final int ACTIVITY_IDLE_TICKS = 5;

	private static final int ABSORPTION_4 = 11734;
	private static final int ABSORPTION_1 = 11737;
	private static final int MAX_DOSES = 28 * 4;

	private int lastCombatTick = Integer.MIN_VALUE;
	private Long surgeAt;
	private boolean wasActive;
	private int inactiveTicks;
	private int lastIdleTicks = Integer.MAX_VALUE;
	private Long idleSince;
	private FarmingActivity confirmedActivity;

	void markCombat(int tick)
	{
		lastCombatTick = tick;
	}

	boolean inCombat(int tick)
	{
		return lastCombatTick != Integer.MIN_VALUE && tick - lastCombatTick <= COMBAT_TICKS;
	}

	void onTick(long nowMs, boolean active, int idleTicks, FarmingActivity action)
	{
		boolean inputOccurred = idleTicks < lastIdleTicks;
		lastIdleTicks = idleTicks;
		if (active || action != null)
		{
			confirmedActivity = action;
			wasActive = true;
			inactiveTicks = 0;
			idleSince = null;
		}
		else if (inputOccurred && confirmedActivity == null)
		{
			wasActive = false;
			inactiveTicks = 0;
			idleSince = null;
		}
		else if (wasActive)
		{
			inactiveTicks++;
			if (inactiveTicks >= ACTIVITY_IDLE_TICKS && idleSince == null)
			{
				confirmedActivity = null;
				wasActive = !inputOccurred;
				idleSince = inputOccurred ? null : nowMs;
			}
		}
	}

	void onGameMessage(String text, long nowMs)
	{
		if (text.contains("A power-up has spawned:") && text.contains("Power surge"))
		{
			surgeAt = nowMs;
		}
	}

	void leftNmz()
	{
		surgeAt = null;
	}

	void reset()
	{
		lastCombatTick = Integer.MIN_VALUE;
		confirmedActivity = null;
		surgeAt = null;
		wasActive = false;
		inactiveTicks = 0;
		lastIdleTicks = Integer.MAX_VALUE;
		idleSince = null;
	}

	static int doses(int[] itemIds)
	{
		int total = 0;
		for (int id : itemIds)
		{
			if (id >= ABSORPTION_4 && id <= ABSORPTION_1)
			{
				total += 4 - (id - ABSORPTION_4);
			}
		}
		return Math.min(total, MAX_DOSES);
	}

	String toJson(long tickTs, int hp, int hpMax, int prayer, int prayerMax, boolean combat,
		int idleTicks, int idleTimeoutTicks, boolean nmz, Integer absorption, Integer doses)
	{
		long idleMs = (long) idleTicks * MS_PER_CLIENT_TICK;
		Long logoutMs = combat ? null : (long) Math.max(0, idleTimeoutTicks - idleTicks) * MS_PER_CLIENT_TICK;
		return "{\"version\":1"
			+ ",\"tickTs\":" + tickTs
			+ ",\"hp\":" + hp + ",\"hpMax\":" + hpMax
			+ ",\"prayer\":" + prayer + ",\"prayerMax\":" + prayerMax
			+ ",\"combat\":" + combat
			+ ",\"idleMs\":" + idleMs
			+ ",\"logoutMs\":" + logoutMs
			+ ",\"nmz\":" + nmz
			+ ",\"absorption\":" + absorption
			+ ",\"doses\":" + doses
			+ ",\"surgeAt\":" + (nmz ? surgeAt : null)
			+ ",\"idleSince\":" + idleSince
			+ (confirmedActivity == null ? "" : ",\"activity\":\"" + confirmedActivity.key + "\"")
			+ ",\"active\":" + (wasActive && idleSince == null)
			+ "}";
	}
}
