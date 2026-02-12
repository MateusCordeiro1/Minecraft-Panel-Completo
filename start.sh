#!/bin/bash

# --- Default values ---
MIN_MEM="1G"
MAX_MEM="2G"
SERVER_JAR="server.jar"

# --- Read from config if it exists ---
if [ -f "server-config.json" ]; then
    echo "Reading configuration from server-config.json..."
    MIN_MEM=$(jq -r '.memory.min // "1G"' server-config.json)
    MAX_MEM=$(jq -r '.memory.max // "2G"' server-config.json)
    
    # Heuristically find the server jar if not explicitly defined
    SERVER_JAR=$(jq -r '.serverJar // "auto"' server-config.json)
    if [ "$SERVER_JAR" == "auto" ]; then
        # Find the most likely server jar (paper, purpur, fabric, etc.)
        # This is a simple heuristic, can be improved
        FOUND_JAR=$(ls -1 *.{jar,JAR} | grep -viE 'installer|original|libraries' | head -n 1)
        if [ -n "$FOUND_JAR" ]; then
            SERVER_JAR=$FOUND_JAR
        else
            # Fallback to a default if no clear candidate is found
            SERVER_JAR="server.jar"
        fi
    fi
    echo "Using JAR: $SERVER_JAR with Memory: Min=${MIN_MEM}, Max=${MAX_MEM}"
fi

# --- Formulate the Java command ---
JAVA_COMMAND="java -Xms${MIN_MEM} -Xmx${MAX_MEM} -jar ${SERVER_JAR} nogui"

# --- Start Playit Tunnel ---
PLAYIT_EXECUTABLE="./playit-linux-amd64"
if [ -f "$PLAYIT_EXECUTABLE" ]; then
    chmod +x $PLAYIT_EXECUTABLE
    echo "Starting playit.gg tunnel in the background..."
    $PLAYIT_EXECUTABLE > playit.log 2>&1 &
    PLAYIT_PID=$!
    trap 'echo "Stopping playit.gg tunnel..."; kill $PLAYIT_PID;' EXIT
    echo "Waiting 5 seconds for the tunnel to establish..."
    sleep 5
else
    echo "Warning: playit.gg executable not found. The server will only be available locally."
fi

# --- Start the Minecraft Server ---
echo "Starting Minecraft server with command: $JAVA_COMMAND"

# Check if we need to use nix-shell
if command -v nix-shell &> /dev/null && [ -f "shell.nix" ]; then
    echo "Detected shell.nix, running server within nix-shell."
    nix-shell --run "$JAVA_COMMAND"
else
    # Run directly if nix-shell is not available or no shell.nix is present
    eval $JAVA_COMMAND
fi

echo "Minecraft server process has stopped."
