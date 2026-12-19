module.exports = {
  requires: {
    bundle: "ai",
  },
  run: [
    {
      when: "{{platform === 'win32' && gpu === 'amd'}}",
      method: "notify",
      params: {
        html: "This app is not compatible with AMD on Windows."
      },
      next: null
    },
    {
      method: "shell.run",
      params: {
        path: "app",
          env: {
            UV_VENV_CLEAR: "1"
          },
        message: [
          "uv venv --relocatable --prompt invoke --python 3.12 --python-preference only-managed env",
        ]
      }
    },
    {
      method: "script.start",
      params: {
        uri: "torch.js",
        params: {
          venv: "env",
          path: "app"
        }
      }
    },
    {
      method: "fs.link",
      params: {
        drive: {
          "models": "app/models",
          "databases": "app/databases",
          "autoimport": "app/autoimport",
          "outputs": "app/outputs",
          "nodes": "app/nodes",
          "text-inversion-output": "app/text-inversion-output",
          "text-inversion-training-data": "app/text-inversion-training-data"
        }
      }
    },
    {
      method: "local.set",
      params: {
        port: "{{port}}"
      }
    },
    {
      // Run the temporary server in the background with its output in a log file,
      // so its download progress does not fight with install-model.js in the terminal.
      method: "shell.run",
      params: {
        shell: "bash",
        venv: "env",
        path: "app",
        env: {
          INVOKEAI_MULTIUSER: "false",
          INVOKEAI_PORT: "{{local.port}}"
        },
        message: [
          "{{platform === 'win32' ? 'env/Scripts/invokeai-web' : 'env/bin/invokeai-web'}} > ../install-server.log 2>&1 & echo invokeai-server-started; wait"
        ],
        on: [{
          event: "/invokeai-server-started/",
          done: true
        }]
      }
    },
    {
      method: "shell.run",
      params: {
        message: [
          "node install-model.js {{local.port}}"
        ]
      }
    },
    {
      method: "notify",
      params: {
        html: "App launched. Click 'start' to get started"
      }
    }
  ]
}
