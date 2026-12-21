-- Remote events shared by the server and the clients.
--
--   EnterCircuit  server -> client  (circuitId, payload) a garage pad was used
--   LeaveCircuit  client -> server  ()                    back to the paddock
--   LapCompleted  client -> server  (circuitId, lap)      a finished valid lap
--   SaveSettings  client -> server  (settings)            assists / camera
--   Notice        server -> client  (text, kind)          e.g. new circuit record
--   Pose          both ways, unreliable: the driving client sends its car
--                 pose; the server relays it (with the sender's UserId) to
--                 the other players on the same circuit.
--
-- The server creates the folder at start-up; clients wait for it.

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Net = {}

Net.FOLDER = "ApexGPRemotes"
local EVENTS = { "EnterCircuit", "LeaveCircuit", "LapCompleted", "SaveSettings", "Notice" }
local UNRELIABLE = { "Pose" }

export type Remotes = {
	EnterCircuit: RemoteEvent,
	LeaveCircuit: RemoteEvent,
	LapCompleted: RemoteEvent,
	SaveSettings: RemoteEvent,
	Notice: RemoteEvent,
	Pose: UnreliableRemoteEvent,
}

--- Server: create the remotes (once).
function Net.create(): Remotes
	local folder = ReplicatedStorage:FindFirstChild(Net.FOLDER)
	if not folder then
		folder = Instance.new("Folder")
		folder.Name = Net.FOLDER
		folder.Parent = ReplicatedStorage
	end
	local out = {}
	for _, name in EVENTS do
		local r = folder:FindFirstChild(name)
		if not r then
			r = Instance.new("RemoteEvent")
			r.Name = name
			r.Parent = folder
		end
		out[name] = r
	end
	for _, name in UNRELIABLE do
		local r = folder:FindFirstChild(name)
		if not r then
			r = Instance.new("UnreliableRemoteEvent")
			r.Name = name
			r.Parent = folder
		end
		out[name] = r
	end
	return out :: any
end

--- Client: wait for the server's remotes.
function Net.get(): Remotes
	local folder = ReplicatedStorage:WaitForChild(Net.FOLDER)
	local out = {}
	for _, name in EVENTS do
		out[name] = folder:WaitForChild(name)
	end
	for _, name in UNRELIABLE do
		out[name] = folder:WaitForChild(name)
	end
	return out :: any
end

-- Player attribute naming the circuit a player is driving ("" = paddock).
Net.CIRCUIT_ATTRIBUTE = "ApexCircuit"

return Net
