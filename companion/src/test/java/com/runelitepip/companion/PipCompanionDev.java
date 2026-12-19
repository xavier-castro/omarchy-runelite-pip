package com.runelitepip.companion;

import net.runelite.client.RuneLite;
import net.runelite.client.externalplugins.ExternalPluginManager;

public class PipCompanionDev
{
	public static void main(String[] args) throws Exception
	{
		ExternalPluginManager.loadBuiltin(PipCompanionPlugin.class);
		RuneLite.main(args);
	}
}
