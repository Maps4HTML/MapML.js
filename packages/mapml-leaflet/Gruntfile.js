module.exports = function(grunt) {
  const path = require('path');
  // A dependency's folder, in this package's node_modules or the workspace's.
  const pkgDir = (name) => path.dirname(require.resolve(`${name}/package.json`));
  const rollup = require('rollup');
  const rollupConfig = require('./rollup.config.js');
  const Diff = require('diff');
  grunt.initConfig({
    pkg: grunt.file.readJSON('package.json'),
    cssmin: {
      options: {
        mergeIntoShorthands: false,
        roundingPrecision: -1
      },
      combine: {
        files: {
          'dist/mapml.css': [pkgDir('leaflet') + '/dist/leaflet.css', pkgDir('leaflet.locatecontrol') + '/dist/L.Control.Locate.css', 'src/mapml.css']
        }
      }
    },
    jshint: {
      files: ['Gruntfile.js', 'src/**/*.js'],
      options: {
        // options here to override JSHint defaults
        globals: {
          console: true,
          module: true,
          document: true
        },
        // ensure that jshint keeps processing after an error
        force: true,
        esversion: 11,
        laxbreak: true // used to fix differences with prettier 
      }
    },
    watch: {
      files: ['<%= jshint.files %>'],
      tasks: ['jshint']
    },
    copy : {
      main : {
        files: [
          {
            expand: true,
            flatten: true,
            filter: 'isFile',
            src: ['index.html'],
            dest: 'dist/'
          },
          {
            expand: true,
            flatten: true,
            filter: 'isFile',
            src: ['src/pmtilesRules.js'],
            dest: 'dist/'
          }
        ],
        options: {
          process: function (content, srcpath) {
            // see patch.diff file for comments on why patching is necessary
            if (srcpath.includes('index.html')) {
              console.log('MODIFYING: ', srcpath);
              var pathToModuleRE =  /dist\/mapml\.js/gi;
              return content.replace(pathToModuleRE,"./mapml.js");
            } else {
              return content;
            }
          }
        }
      },
      images: {
        // if you pass images through the process function, it corrupts them,
        // so you have to do this in a separate grunt 'target' ('main' being the
        // default one, I believe).
        files: [
          {
            expand: true,
            cwd: pkgDir('leaflet') + '/dist/images/',
            flatten: true,
            filter: 'isFile',
            src: ['*.png'],
            dest: 'dist/images/'
          },
          {
            expand: true,
            flatten: true,
            filter: 'isFile',
            src: ['w3community.ico'],
            dest: 'dist/images/'
          }
        ]
      },
      experiments: {
        files: [
          {
            expand: true,
            cwd: 'dist',
            src: ['**'],
            dest: '../../../experiments/dist/mapml-leaflet'
          }
        ]
      },
      extension: {
        files: [
          {
            expand: true,
            src: ['dist/*'],
            dest: '../../../mapml-extension/src'
          }
        ]
      },
      geoserver: {
        files: [
          {
            expand: true,
            cwd: 'dist',
            src: ['*.js','*.map','*.css'],
            dest: '../../../geoserver/src/extension/mapml/src/main/resources/viewer/widget'
          }
        ]
      },
      docs: {
        files: [
          {
            expand: true,
            src: ['dist/*'],
            dest: '../../../web-map-doc/static'
          }
        ]
      },
      mapmlify: {
        files: [
          {
            expand: true,
            cwd: 'dist',
            src: ['**'],
            dest: '../../../mapmlify/dist'
          }
        ]
      }
    },
    clean: {
      dist: ['dist'],
      tidyup: ['dist/mapmlviewer.js'],
      experiments: {
        options: {force: true},
        src: ['../../../experiments/dist/mapml-leaflet']
      },
      extension: {
        options: {force: true},
        src: ['../../../mapml-extension/src/dist']
      },
      geoserver: {
        options: {force: true},
        src: [
          '../../../geoserver/src/extension/mapml/src/main/resources/viewer/widget/*.js',
          '../../../geoserver/src/extension/mapml/src/main/resources/viewer/widget/*.map',
          '../../../geoserver/src/extension/mapml/src/main/resources/viewer/widget/*.css'
        ]
      },
      docs: {
        options: {force: true},
        src: ['../../../web-map-doc/dist']
      },
      mapmlify: {
        options: {force: true},
        src: ['../../../mapmlify/dist']
      }
    },
    prettier: {
      // options come from .prettierrc: https://prettier.io/docs/en/options.html
      files: {
        src: [
          "src/**/*.js"
        ]
      }
    }
  });

  grunt.loadNpmTasks('grunt-contrib-jshint');
  grunt.loadNpmTasks('grunt-contrib-watch');
  grunt.loadNpmTasks('grunt-contrib-copy');
  grunt.loadNpmTasks('grunt-contrib-cssmin');
  grunt.loadNpmTasks('grunt-contrib-clean');

  // grunt-prettier is no longer maintained and is stuck on Prettier 2
  grunt.registerMultiTask('prettier', 'Format files in place with Prettier', async function() {
    const done = this.async();
    try {
      const prettier = require('prettier');
      let changed = 0;
      for (const file of this.filesSrc) {
        const options = await prettier.resolveConfig(file);
        const source = grunt.file.read(file);
        const formatted = await prettier.format(source, { ...options, filepath: file });
        if (formatted !== source) {
          grunt.file.write(file, formatted);
          grunt.log.writeln(`Formatted ${file}`);
          changed++;
        }
      }
      grunt.log.ok(`${this.filesSrc.length} files checked, ${changed} formatted.`);
      done();
    } catch (error) {
      grunt.log.error(error.message);
      done(false);
    }
  });

  // "grunt-rollup" plugin seems no longer maintained
  grunt.registerTask('customRollup', 'A custom Rollup build task', async function() {
    const done = this.async();
    try {
      // Use the configuration loaded from rollup.config.js
      const bundle = await rollup.rollup(rollupConfig);
      await bundle.write(rollupConfig.output);

      console.log('Rollup build completed successfully.');
      done();
    } catch (error) {
      console.error('Rollup build failed:', error);
      done(false);
    }
  });
  grunt.registerTask('format', ['prettier', 'jshint']);
  grunt.registerTask('default', ['clean:dist', 'copy:main', 'copy:images', 'format', 'customRollup', 'cssmin']);
  grunt.registerTask('experiments', ['clean:experiments', 'default', 'copy:experiments']);
  grunt.registerTask('extension', ['clean:extension', 'default', 'copy:extension']);
  grunt.registerTask('geoserver', ['clean:geoserver', 'default', 'copy:geoserver']);
  grunt.registerTask('docs', ['clean:docs', 'default', 'copy:docs']);
  grunt.registerTask('mapmlify', ['clean:mapmlify', 'default', 'copy:mapmlify']);
  grunt.registerTask('sync', ['default', 'experiments', 'extension', 'docs']);

};
