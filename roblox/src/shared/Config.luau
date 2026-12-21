-- Game-wide settings. Edit freely.

local Config = {}

-- World scale: the simulation runs in metres; Roblox parts are placed in
-- studs. Roblox's own convention is 1 stud = 0.28 m.
Config.STUDS_PER_METER = 1 / 0.28

-- Circuits are built on each client, far away from the paddock hub, so the
-- two never overlap. All circuits share this origin (only one is loaded per
-- client at a time).
Config.CIRCUIT_ORIGIN = Vector3.new(0, 0, 30000)

-- Physics runs at a fixed rate on the client that drives the car.
Config.PHYSICS_HZ = 240

-- How often (Hz) a driving client sends its car pose to the server, which
-- relays it to the other players on the same circuit.
Config.POSE_RATE = 15

-- Optional sound asset ids ("rbxassetid://123..."). Leave empty for silence.
-- A looped engine note (about 6000 rpm when PlaybackSpeed = 1) works best.
Config.Sounds = {
	Engine = "",
	Skid = "",
	Impact = "",
	LightBeep = "",
}

-- Optional: a Model with your imported Blender car (see README). When a model
-- named this exists in ReplicatedStorage it is used instead of the built-in
-- part-built car.
Config.IMPORTED_CAR_NAME = "ApexCarMesh"

-- Livery colours; each player gets one from this list (by UserId).
Config.Liveries = {
	{ primary = Color3.fromRGB(20, 80, 200), accent = Color3.fromRGB(255, 120, 20) },
	{ primary = Color3.fromRGB(200, 20, 30), accent = Color3.fromRGB(250, 250, 250) },
	{ primary = Color3.fromRGB(10, 120, 90), accent = Color3.fromRGB(240, 200, 40) },
	{ primary = Color3.fromRGB(240, 240, 245), accent = Color3.fromRGB(30, 30, 35) },
	{ primary = Color3.fromRGB(255, 140, 0), accent = Color3.fromRGB(20, 40, 90) },
	{ primary = Color3.fromRGB(90, 30, 150), accent = Color3.fromRGB(0, 220, 200) },
	{ primary = Color3.fromRGB(30, 30, 35), accent = Color3.fromRGB(230, 30, 60) },
	{ primary = Color3.fromRGB(120, 200, 255), accent = Color3.fromRGB(250, 80, 160) },
}

function Config.liveryFor(userId: number)
	return Config.Liveries[(math.abs(userId) % #Config.Liveries) + 1]
end

-- Lap submissions faster than length / this speed are rejected by the server.
Config.MAX_AVERAGE_SPEED = 95 -- m/s

return Config
